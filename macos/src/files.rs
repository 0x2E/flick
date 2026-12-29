use std::{fs, path::Path, time::SystemTime};

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundFile {
    pub id: String,
    pub name: String,
    pub path: String,
    pub display_dir: String,
    pub kind: String,
    pub size: String,
    pub modified: String,
}

/// Builds a safe Spotlight predicate (`mdfind` argument) without shell interpolation.
pub fn build_spotlight_predicate(raw_query: &str) -> Option<String> {
    let trimmed = raw_query.trim();
    if trimmed.is_empty() {
        return None;
    }
    let mut escaped = String::with_capacity(trimmed.len() + 8);
    for ch in trimmed.chars() {
        match ch {
            '\\' | '\'' | '"' | '*' | '?' => {
                escaped.push('\\');
                escaped.push(ch);
            }
            '\0' | '\n' | '\r' => continue,
            _ => escaped.push(ch),
        }
    }
    if escaped.is_empty() {
        return None;
    }
    Some(format!("kMDItemFSName == '*{escaped}*'cdw"))
}

/// Excludes cache, build, trash, and VCS internals so search results stay crisp and relevant.
pub fn is_noisy_path(path: &str) -> bool {
    const NOISY_SEGMENTS: &[&str] = &[
        "/.git/",
        "/node_modules/",
        "/Library/Caches/",
        "/Library/Application Support/",
        "/Library/Containers/",
        "/Library/Group Containers/",
        "/Library/Logs/",
        "/.Trash/",
        "/.cargo/",
        "/.nsh/",
        "/target/debug/",
        "/target/release/",
    ];
    NOISY_SEGMENTS.iter().any(|seg| path.contains(seg))
}

pub fn classify_file_kind(path: &Path, is_dir: bool) -> &'static str {
    if is_dir {
        return "folder";
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "md" | "markdown" | "txt" | "rtf" => "md",
        "pdf" => "pdf",
        "rs" | "ts" | "tsx" | "js" | "jsx" | "mjs" | "go" | "py" | "swift" | "c" | "cpp"
        | "h" | "json" | "toml" | "yaml" | "yml" | "sh" | "html" | "css" | "sql" => "code",
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg" | "heic" | "ico" => "image",
        "xls" | "xlsx" | "csv" | "numbers" => "sheet",
        "zip" | "tar" | "gz" | "tgz" | "dmg" | "pkg" | "7z" | "rar" => "archive",
        _ => "file",
    }
}

pub fn shorten_home_dir(path: &Path, home: Option<&Path>) -> String {
    let parent = path.parent().unwrap_or_else(|| Path::new("/"));
    if let Some(h) = home {
        if parent == h {
            return "~".to_owned();
        }
        if let Ok(rel) = parent.strip_prefix(h) {
            return format!("~/{}", rel.to_string_lossy());
        }
    }
    parent.to_string_lossy().into_owned()
}

pub fn format_size(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    let b = bytes as f64;
    if b >= GB {
        format!("{:.1} GB", b / GB)
    } else if b >= MB {
        format!("{:.1} MB", b / MB)
    } else if b >= KB {
        format!("{:.0} KB", b / KB)
    } else {
        format!("{bytes} B")
    }
}

pub fn format_relative_time(modified: SystemTime, now: SystemTime) -> String {
    let Ok(delta) = now.duration_since(modified) else {
        return "Just now".to_owned();
    };
    let secs = delta.as_secs();
    if secs < 60 {
        "Just now".to_owned()
    } else if secs < 3600 {
        format!("{}m ago", secs / 60)
    } else if secs < 86_400 {
        format!("{}h ago", secs / 3600)
    } else if secs < 86_400 * 2 {
        "Yesterday".to_owned()
    } else if secs < 86_400 * 30 {
        format!("{}d ago", secs / 86_400)
    } else {
        format!("{}w ago", secs / (86_400 * 7))
    }
}

pub fn describe_file(path: &Path, home: Option<&Path>, now: SystemTime) -> Option<FoundFile> {
    let name = path.file_name()?.to_str()?.to_owned();
    if name.starts_with('.') || name.ends_with(".app") {
        return None;
    }
    let meta = fs::metadata(path).ok()?;
    let is_dir = meta.is_dir();
    let path_str = path.to_string_lossy().into_owned();
    let modified = meta
        .modified()
        .map(|t| format_relative_time(t, now))
        .unwrap_or_default();
    let size = if is_dir {
        "Folder".to_owned()
    } else {
        format_size(meta.len())
    };
    Some(FoundFile {
        id: path_str.clone(),
        name,
        path: path_str,
        display_dir: shorten_home_dir(path, home),
        kind: classify_file_kind(path, is_dir).to_owned(),
        size,
        modified,
    })
}

#[cfg(target_os = "macos")]
pub fn search_macos_files(query: &str, limit: usize) -> Vec<FoundFile> {
    use std::{env, path::PathBuf, process::Command};

    let Some(predicate) = build_spotlight_predicate(query) else {
        return Vec::new();
    };
    let home = env::var_os("HOME").map(PathBuf::from);
    let mut cmd = Command::new("mdfind");
    if let Some(ref h) = home {
        cmd.args(["-onlyin", &h.to_string_lossy()]);
    }
    cmd.arg(&predicate);

    let Ok(output) = cmd.output() else {
        return Vec::new();
    };
    if !output.status.success() {
        return Vec::new();
    }

    let now = SystemTime::now();
    let cap = limit.clamp(1, 20);
    let mut results = Vec::with_capacity(cap);
    for line in String::from_utf8_lossy(&output.stdout).lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || is_noisy_path(trimmed) {
            continue;
        }
        if let Some(file) = describe_file(Path::new(trimmed), home.as_deref(), now) {
            results.push(file);
            if results.len() >= cap {
                break;
            }
        }
    }
    results
}

#[cfg(target_os = "macos")]
pub fn open_macos_file(path: &str, reveal: bool) -> Result<(), String> {
    use std::process::Command;

    let p = Path::new(path);
    if !p.exists() {
        return Err(format!("file does not exist: {path}"));
    }
    let mut cmd = Command::new("open");
    if reveal {
        cmd.arg("-R");
    }
    cmd.arg(p);
    let status = cmd
        .status()
        .map_err(|e| format!("failed to invoke open: {e}"))?;
    if !status.success() {
        return Err(format!("open exited with status {status}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, UNIX_EPOCH};

    #[test]
    fn describes_real_files_and_skips_hidden_or_app_bundles() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let home = std::env::temp_dir().join(format!("flick-files-{}-{nanos}", std::process::id()));
        let docs = home.join("Documents");
        fs::create_dir_all(&docs).unwrap();
        let report = docs.join("Q4-Report.pdf");
        fs::write(&report, b"pdf-bytes").unwrap();
        let hidden = docs.join(".secret");
        fs::write(&hidden, b"x").unwrap();

        let described = describe_file(&report, Some(&home), SystemTime::now()).unwrap();
        assert_eq!(described.name, "Q4-Report.pdf");
        assert_eq!(described.display_dir, "~/Documents");
        assert_eq!(described.kind, "pdf");
        assert_eq!(described.size, "9 B");
        assert!(describe_file(&hidden, Some(&home), SystemTime::now()).is_none());

        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn escapes_spotlight_predicate_safely() {
        assert_eq!(
            build_spotlight_predicate("report"),
            Some("kMDItemFSName == '*report*'cdw".to_owned())
        );
        assert_eq!(
            build_spotlight_predicate("a'b*c?d"),
            Some("kMDItemFSName == '*a\\'b\\*c\\?d*'cdw".to_owned())
        );
        assert_eq!(build_spotlight_predicate("   "), None);
    }

    #[test]
    fn filters_noisy_paths_and_classifies_kinds() {
        assert!(is_noisy_path("/Users/me/proj/node_modules/pkg/index.js"));
        assert!(is_noisy_path("/Users/me/Library/Caches/com.apple/foo"));
        assert!(!is_noisy_path("/Users/me/Documents/Q4-Report.pdf"));

        assert_eq!(classify_file_kind(Path::new("a.PDF"), false), "pdf");
        assert_eq!(classify_file_kind(Path::new("notes.md"), false), "md");
        assert_eq!(classify_file_kind(Path::new("main.rs"), false), "code");
        assert_eq!(classify_file_kind(Path::new("Projects"), true), "folder");
    }

    #[test]
    fn shortens_home_and_formats_sizes_and_times() {
        let home = Path::new("/Users/me");
        assert_eq!(
            shorten_home_dir(Path::new("/Users/me/Documents/a.md"), Some(home)),
            "~/Documents"
        );
        assert_eq!(shorten_home_dir(Path::new("/Users/me/Notes"), Some(home)), "~");
        assert_eq!(format_size(512), "512 B");
        assert_eq!(format_size(18 * 1024), "18 KB");
        assert_eq!(format_size(3 * 1024 * 1024), "3.0 MB");

        let now = UNIX_EPOCH + Duration::from_secs(10_000_000);
        assert_eq!(
            format_relative_time(now - Duration::from_secs(30), now),
            "Just now"
        );
        assert_eq!(
            format_relative_time(now - Duration::from_secs(600), now),
            "10m ago"
        );
        assert_eq!(
            format_relative_time(now - Duration::from_secs(90_000), now),
            "Yesterday"
        );
    }
}
