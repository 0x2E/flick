use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

const PREFS_FILENAME: &str = "prefs.json";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUsage {
    #[serde(default)]
    pub count: u32,
    #[serde(default)]
    pub last_used_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlickPrefs {
    /// Canonical NSH shortcut (e.g. "alt+space"), or None when unset (default on first launch).
    #[serde(default)]
    pub hotkey: Option<String>,
    /// "system", "light", or "dark".
    #[serde(default = "default_theme")]
    pub theme: String,
    /// Whether to show a menu bar icon (hidden by default; Dock is always hidden via LSUIElement).
    #[serde(default)]
    pub show_menu_bar_icon: bool,
    /// Local frecency counts keyed by canonical app path.
    #[serde(default)]
    pub app_usage: HashMap<String, AppUsage>,
}

fn default_theme() -> String {
    "system".to_owned()
}

impl Default for FlickPrefs {
    fn default() -> Self {
        Self {
            hotkey: None,
            theme: default_theme(),
            show_menu_bar_icon: false,
            app_usage: HashMap::new(),
        }
    }
}

pub struct PrefsStore {
    path: PathBuf,
    state: Mutex<FlickPrefs>,
}

impl PrefsStore {
    pub fn open(data_dir: &Path) -> Self {
        let path = data_dir.join(PREFS_FILENAME);
        let initial = fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<FlickPrefs>(&raw).ok())
            .map(sanitize_prefs)
            .unwrap_or_default();
        Self {
            path,
            state: Mutex::new(initial),
        }
    }

    pub fn snapshot(&self) -> FlickPrefs {
        self.state.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub fn hotkey(&self) -> Option<String> {
        self.state
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .hotkey
            .clone()
    }

    pub fn to_public_json(&self) -> Value {
        let snap = self.snapshot();
        json!({
            "hotkey": snap.hotkey,
            "theme": snap.theme,
            "showMenuBarIcon": snap.show_menu_bar_icon,
        })
    }

    pub fn update_from_payload(&self, payload: &Value) -> Result<Value, String> {
        let obj = payload
            .as_object()
            .ok_or_else(|| "prefs update payload must be an object".to_owned())?;

        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let mut next = guard.clone();

        if let Some(raw_hk) = obj.get("hotkey") {
            if raw_hk.is_null() {
                next.hotkey = None;
            } else if let Some(s) = raw_hk.as_str() {
                let normalized = s.trim().to_lowercase();
                if normalized.is_empty() {
                    next.hotkey = None;
                } else {
                    next.hotkey = Some(normalized);
                }
            } else {
                return Err("hotkey must be a string or null".to_owned());
            }
        }

        if let Some(raw_theme) = obj.get("theme") {
            let s = raw_theme
                .as_str()
                .ok_or_else(|| "theme must be a string".to_owned())?;
            match s {
                "system" | "light" | "dark" => next.theme = s.to_owned(),
                _ => return Err(format!("unsupported theme: {s}")),
            }
        }

        if let Some(raw_menu_bar) = obj.get("showMenuBarIcon") {
            let enabled = raw_menu_bar
                .as_bool()
                .ok_or_else(|| "showMenuBarIcon must be a boolean".to_owned())?;
            next.show_menu_bar_icon = enabled;
        }

        persist_atomic(&self.path, &next)?;
        let out = json!({
            "hotkey": next.hotkey,
            "theme": next.theme,
            "showMenuBarIcon": next.show_menu_bar_icon,
        });
        *guard = next;
        Ok(out)
    }

    pub fn record_app_launch(&self, app_id: &str) -> Result<(), String> {
        if app_id.trim().is_empty() {
            return Ok(());
        }
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let mut next = guard.clone();
        let entry = next.app_usage.entry(app_id.to_owned()).or_default();
        entry.count = entry.count.saturating_add(1);
        entry.last_used_ms = now_ms;
        persist_atomic(&self.path, &next)?;
        *guard = next;
        Ok(())
    }

    pub fn usage_map(&self) -> HashMap<String, AppUsage> {
        self.state
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .app_usage
            .clone()
    }
}

fn sanitize_prefs(mut prefs: FlickPrefs) -> FlickPrefs {
    prefs.hotkey = prefs
        .hotkey
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());
    if !matches!(prefs.theme.as_str(), "system" | "light" | "dark") {
        prefs.theme = default_theme();
    }
    prefs
}

fn persist_atomic(path: &Path, prefs: &FlickPrefs) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(prefs)
        .map_err(|e| format!("failed to serialize prefs: {e}"))?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create prefs directory: {e}"))?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, bytes).map_err(|e| format!("failed to write prefs temp file: {e}"))?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("failed to replace prefs file: {e}")
    })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "flick-prefs-{label}-{}-{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn default_hotkey_is_unset_and_persists_changes() {
        let dir = temp_dir("default");
        let store = PrefsStore::open(&dir);
        assert_eq!(store.hotkey(), None);
        assert_eq!(store.snapshot().theme, "system");
        assert!(!store.snapshot().show_menu_bar_icon);
        assert_eq!(
            store.to_public_json(),
            json!({ "hotkey": null, "theme": "system", "showMenuBarIcon": false })
        );

        let updated = store
            .update_from_payload(&json!({
                "hotkey": "Alt+Space",
                "theme": "dark",
                "showMenuBarIcon": true
            }))
            .unwrap();
        assert_eq!(
            updated,
            json!({ "hotkey": "alt+space", "theme": "dark", "showMenuBarIcon": true })
        );

        let reloaded = PrefsStore::open(&dir);
        assert_eq!(reloaded.hotkey().as_deref(), Some("alt+space"));
        assert_eq!(reloaded.snapshot().theme, "dark");
        assert!(reloaded.snapshot().show_menu_bar_icon);

        let cleared = reloaded
            .update_from_payload(&json!({ "hotkey": null, "showMenuBarIcon": false }))
            .unwrap();
        assert_eq!(
            cleared,
            json!({ "hotkey": null, "theme": "dark", "showMenuBarIcon": false })
        );
        assert_eq!(PrefsStore::open(&dir).hotkey(), None);
        assert!(!PrefsStore::open(&dir).snapshot().show_menu_bar_icon);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn corrupt_prefs_falls_back_safely() {
        let dir = temp_dir("corrupt");
        fs::write(dir.join(PREFS_FILENAME), "{bad json").unwrap();
        let store = PrefsStore::open(&dir);
        assert_eq!(store.hotkey(), None);
        assert_eq!(store.snapshot().theme, "system");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn records_app_launch_frecency() {
        let dir = temp_dir("usage");
        let store = PrefsStore::open(&dir);
        store.record_app_launch("/Applications/Arc.app").unwrap();
        store.record_app_launch("/Applications/Arc.app").unwrap();

        let reloaded = PrefsStore::open(&dir);
        let usage = reloaded.usage_map();
        assert_eq!(usage.get("/Applications/Arc.app").unwrap().count, 2);
        assert!(usage.get("/Applications/Arc.app").unwrap().last_used_ms > 0);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_invalid_theme_or_hotkey_types() {
        let dir = temp_dir("invalid");
        let store = PrefsStore::open(&dir);
        assert!(store.update_from_payload(&json!({ "theme": "neon" })).is_err());
        assert!(store.update_from_payload(&json!({ "hotkey": 123 })).is_err());
        assert!(store.update_from_payload(&json!({ "showMenuBarIcon": "yes" })).is_err());
        assert!(store.update_from_payload(&Value::Null).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
