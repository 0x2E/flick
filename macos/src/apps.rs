use std::{
    collections::{HashMap, HashSet},
    env, fs,
    path::{Path, PathBuf},
};

use serde::Serialize;

use crate::prefs::AppUsage;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredApp {
    pub id: String,
    pub name: String,
    pub path: String,
    pub subtitle: String,
    pub keywords: Vec<String>,
    pub running: bool,
    pub launch_count: u32,
    pub last_used_ms: u64,
}

/// Default macOS application search roots (shallow scan; zero background indexing).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn default_app_roots() -> Vec<(PathBuf, &'static str)> {
    let mut roots = vec![
        (PathBuf::from("/Applications"), "Application"),
        (PathBuf::from("/System/Applications"), "System"),
        (PathBuf::from("/System/Applications/Utilities"), "Utilities"),
    ];
    if let Some(home) = env::var_os("HOME") {
        roots.push((PathBuf::from(home).join("Applications"), "Application"));
    }
    roots
}

/// Scans `.app` bundles under `roots` (max depth 2) plus optional explicit bundles (e.g. Finder.app).
pub fn discover_apps_in_roots(
    roots: &[(PathBuf, &str)],
    extra_bundles: &[(PathBuf, &str)],
    running_paths: &HashSet<String>,
    usage: &HashMap<String, AppUsage>,
) -> Vec<DiscoveredApp> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();

    for (bundle_path, subtitle) in extra_bundles {
        if bundle_path.is_dir() {
            push_bundle(bundle_path, subtitle, running_paths, usage, &mut seen, &mut out);
        }
    }

    for (root, subtitle) in roots {
        scan_dir(root, subtitle, 0, 2, running_paths, usage, &mut seen, &mut out);
    }

    out.sort_by(|a, b| {
        b.launch_count
            .cmp(&a.launch_count)
            .then_with(|| b.last_used_ms.cmp(&a.last_used_ms))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    out
}

fn scan_dir(
    dir: &Path,
    subtitle: &str,
    depth: usize,
    max_depth: usize,
    running_paths: &HashSet<String>,
    usage: &HashMap<String, AppUsage>,
    seen: &mut HashSet<String>,
    out: &mut Vec<DiscoveredApp>,
) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(file_name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if file_name.starts_with('.') {
            continue;
        }
        if file_name.ends_with(".app") && path.is_dir() {
            push_bundle(&path, subtitle, running_paths, usage, seen, out);
        } else if depth + 1 < max_depth && path.is_dir() {
            scan_dir(&path, subtitle, depth + 1, max_depth, running_paths, usage, seen, out);
        }
    }
}

fn push_bundle(
    path: &Path,
    subtitle: &str,
    running_paths: &HashSet<String>,
    usage: &HashMap<String, AppUsage>,
    seen: &mut HashSet<String>,
    out: &mut Vec<DiscoveredApp>,
) {
    let canonical = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    let path_str = canonical.to_string_lossy().into_owned();
    if !seen.insert(path_str.clone()) {
        return;
    }

    let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
        return;
    };
    let name = stem.trim().to_owned();
    if name.is_empty() {
        return;
    }

    let running = running_paths.contains(&path_str)
        || running_paths.contains(path.to_string_lossy().as_ref());
    let stats = usage.get(&path_str).cloned().unwrap_or_default();

    out.push(DiscoveredApp {
        id: path_str.clone(),
        name,
        path: path_str,
        subtitle: subtitle.to_owned(),
        keywords: Vec::new(),
        running,
        launch_count: stats.count,
        last_used_ms: stats.last_used_ms,
    });
}

/// Extracts `.app` bundle paths from `ps -axo comm=` output (lines containing `.app/Contents/MacOS/`).
pub fn parse_running_app_bundles(ps_stdout: &str) -> HashSet<String> {
    let mut out = HashSet::new();
    for line in ps_stdout.lines() {
        let trimmed = line.trim();
        if let Some(idx) = trimmed.find(".app/Contents/") {
            let bundle = &trimmed[..idx + 4];
            if !bundle.is_empty() {
                out.insert(bundle.to_owned());
            }
        }
    }
    out
}

#[cfg(target_os = "macos")]
pub fn list_macos_apps(usage: &HashMap<String, AppUsage>) -> Vec<DiscoveredApp> {
    use std::process::Command;

    let running = Command::new("ps")
        .args(["-axo", "comm="])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| parse_running_app_bundles(&String::from_utf8_lossy(&o.stdout)))
        .unwrap_or_default();

    let roots = default_app_roots();
    let root_refs: Vec<(PathBuf, &str)> = roots.into_iter().collect();
    let extras = vec![(
        PathBuf::from("/System/Library/CoreServices/Finder.app"),
        "System",
    )];
    discover_apps_in_roots(&root_refs, &extras, &running, usage)
}

#[cfg(target_os = "macos")]
pub fn launch_macos_app(path: &str) -> Result<(), String> {
    use std::process::Command;

    let p = Path::new(path);
    if !p.exists() {
        return Err(format!("application does not exist: {path}"));
    }
    let status = Command::new("open")
        .arg(p)
        .status()
        .map_err(|e| format!("failed to launch app: {e}"))?;
    if !status.success() {
        return Err(format!("open exited with status {status}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "flick-apps-{label}-{}-{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn discovers_apps_and_ranks_by_frecency() {
        let dir = temp_dir("scan");
        let apps_dir = dir.join("Applications");
        let nested = apps_dir.join("Utilities");
        fs::create_dir_all(apps_dir.join("Arc.app")).unwrap();
        fs::create_dir_all(apps_dir.join("Ghostty.app")).unwrap();
        fs::create_dir_all(apps_dir.join(".Hidden.app")).unwrap();
        fs::create_dir_all(nested.join("Activity Monitor.app")).unwrap();

        let ghostty_path = apps_dir
            .join("Ghostty.app")
            .canonicalize()
            .unwrap()
            .to_string_lossy()
            .into_owned();
        let mut usage = HashMap::new();
        usage.insert(
            ghostty_path.clone(),
            AppUsage {
                count: 5,
                last_used_ms: 1000,
            },
        );
        let mut running = HashSet::new();
        running.insert(ghostty_path);

        let found = discover_apps_in_roots(
            &[(apps_dir.clone(), "Application")],
            &[],
            &running,
            &usage,
        );
        let names: Vec<&str> = found.iter().map(|a| a.name.as_str()).collect();
        assert_eq!(names, vec!["Ghostty", "Activity Monitor", "Arc"]);
        assert!(found[0].running);
        assert_eq!(found[0].launch_count, 5);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn parses_running_app_bundles_from_ps_output() {
        let sample = "\
/Applications/Ghostty.app/Contents/MacOS/ghostty
/System/Library/CoreServices/Finder.app/Contents/MacOS/Finder
/usr/sbin/cfprefsd
";
        let running = parse_running_app_bundles(sample);
        assert!(running.contains("/Applications/Ghostty.app"));
        assert!(running.contains("/System/Library/CoreServices/Finder.app"));
        assert_eq!(running.len(), 2);
    }
}
