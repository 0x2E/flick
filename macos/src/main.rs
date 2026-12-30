mod apps;
mod files;
mod prefs;

#[cfg(target_os = "macos")]
fn main() -> std::process::ExitCode {
    macos_app::run()
}

#[cfg(not(target_os = "macos"))]
fn main() -> std::process::ExitCode {
    eprintln!("flick-macos GUI host requires macOS (AppKit). Run `cargo test` here to verify host logic.");
    std::process::ExitCode::FAILURE
}

#[cfg(target_os = "macos")]
mod macos_app {
    use std::{
        env, fs,
        path::PathBuf,
        process::ExitCode,
        sync::Arc,
        thread,
        time::Duration,
    };

    use nsh_engine::HostChannel;
    use nsh_platform_macos::{
        ActivationPolicy, AppOptions, AppSource, AssetBase, Bundle, Limits, quit_app, run_app,
        set_ui_sets,
    };
    use serde_json::json;

    use crate::{
        apps::{launch_macos_app, list_macos_apps},
        files::{open_macos_file, search_macos_files},
        prefs::PrefsStore,
    };

    struct CliArgs {
        bundle: Option<PathBuf>,
        data_dir: Option<PathBuf>,
        headless: bool,
        smoke_exit_ms: Option<u64>,
    }

    fn parse_args() -> CliArgs {
        let mut out = CliArgs {
            bundle: None,
            data_dir: None,
            headless: false,
            smoke_exit_ms: None,
        };
        let mut args = env::args().skip(1);
        while let Some(arg) = args.next() {
            match arg.as_str() {
                #[cfg(debug_assertions)]
                "--bundle" => out.bundle = args.next().map(PathBuf::from),
                "--data-dir" => out.data_dir = args.next().map(PathBuf::from),
                "--headless" => out.headless = true,
                "--smoke-exit-ms" => {
                    out.smoke_exit_ms = args.next().and_then(|v| v.parse::<u64>().ok());
                }
                _ => {}
            }
        }
        out
    }

    fn resolve_bundle_path() -> Option<PathBuf> {
        let exe = env::current_exe().ok()?.canonicalize().ok()?;
        let macos_dir = exe.parent()?;
        let contents_dir = macos_dir.parent()?;
        Some(contents_dir.join("Resources/nsh/bundle.nshc"))
    }

    fn default_data_dir() -> PathBuf {
        if let Some(home) = env::var_os("HOME") {
            return PathBuf::from(home).join("Library/Application Support/dev.flick.app");
        }
        PathBuf::from(".flick")
    }

    pub fn run() -> ExitCode {
        let cli = parse_args();
        let bundle_path = cli
            .bundle
            .or_else(resolve_bundle_path)
            .unwrap_or_else(|| PathBuf::from("bundle.nshc"));
        let data_dir = cli.data_dir.unwrap_or_else(default_data_dir);
        let nsh_dir = bundle_path
            .parent()
            .map(std::path::Path::to_path_buf)
            .unwrap_or_else(|| PathBuf::from("."));

        if let Err(e) = fs::create_dir_all(&data_dir) {
            eprintln!(
                "flick-macos: failed to create data dir {}: {e}",
                data_dir.display()
            );
            return ExitCode::FAILURE;
        }

        // SAFETY: bundle.nshc is packaged inside our own app bundle Resources.
        let bundle = match unsafe { Bundle::read_trusted(&bundle_path) } {
            Ok(b) => b,
            Err(e) => {
                eprintln!(
                    "flick-macos: failed to load NSH bundle {}: {e}",
                    bundle_path.display()
                );
                return ExitCode::FAILURE;
            }
        };

        let prefs = Arc::new(PrefsStore::open(&data_dir));
        let initial_size = if prefs.hotkey().is_some() {
            (640, 58)
        } else {
            (640, 464)
        };

        let channel = HostChannel::new();

        // Preferences: hotkey (default None) & theme.
        {
            let prefs = Arc::clone(&prefs);
            channel.handle("flick.prefs.get", move |call| {
                if let Some(reply) = call.into_reply() {
                    reply.reply(Ok(prefs.to_public_json()));
                }
            });
        }
        {
            let prefs = Arc::clone(&prefs);
            channel.handle("flick.prefs.set", move |mut call| {
                let data = call.take_data();
                if let Some(reply) = call.into_reply() {
                    reply.reply(prefs.update_from_payload(&data));
                }
            });
        }

        // Apps: scan installed .app bundles off the UI thread & launch via LaunchServices.
        {
            let prefs = Arc::clone(&prefs);
            channel.handle("flick.apps.list", move |call| {
                let Some(reply) = call.into_reply() else {
                    return;
                };
                let usage = prefs.usage_map();
                thread::spawn(move || {
                    let apps = list_macos_apps(&usage);
                    reply.reply(Ok(json!({ "apps": apps })));
                });
            });
        }
        {
            let prefs = Arc::clone(&prefs);
            channel.handle("flick.apps.launch", move |mut call| {
                let data = call.take_data();
                let Some(reply) = call.into_reply() else {
                    return;
                };
                let path = data
                    .get("path")
                    .and_then(|v| v.as_str())
                    .map(str::to_owned);
                let id = data
                    .get("id")
                    .and_then(|v| v.as_str())
                    .map(str::to_owned);
                let prefs = Arc::clone(&prefs);
                thread::spawn(move || {
                    let Some(path) = path else {
                        reply.reply(Err("missing string field path".to_owned()));
                        return;
                    };
                    let res = launch_macos_app(&path).map(|()| {
                        let _ = prefs.record_app_launch(id.as_deref().unwrap_or(&path));
                        json!({ "ok": true })
                    });
                    reply.reply(res);
                });
            });
        }

        // Files: query Spotlight index via `mdfind` asynchronously & open / reveal in Finder.
        {
            channel.handle("flick.files.search", move |mut call| {
                let data = call.take_data();
                let Some(reply) = call.into_reply() else {
                    return;
                };
                let query = data
                    .get("query")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_owned();
                let limit = data
                    .get("limit")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(10) as usize;
                thread::spawn(move || {
                    let files = search_macos_files(&query, limit);
                    reply.reply(Ok(json!({ "files": files })));
                });
            });
        }
        {
            channel.handle("flick.files.open", move |mut call| {
                let data = call.take_data();
                let Some(reply) = call.into_reply() else {
                    return;
                };
                let path = data
                    .get("path")
                    .and_then(|v| v.as_str())
                    .map(str::to_owned);
                thread::spawn(move || {
                    let Some(path) = path else {
                        reply.reply(Err("missing string field path".to_owned()));
                        return;
                    };
                    reply.reply(open_macos_file(&path, false).map(|()| json!({ "ok": true })));
                });
            });
        }
        {
            channel.handle("flick.files.reveal", move |mut call| {
                let data = call.take_data();
                let Some(reply) = call.into_reply() else {
                    return;
                };
                let path = data
                    .get("path")
                    .and_then(|v| v.as_str())
                    .map(str::to_owned);
                thread::spawn(move || {
                    let Some(path) = path else {
                        reply.reply(Err("missing string field path".to_owned()));
                        return;
                    };
                    reply.reply(open_macos_file(&path, true).map(|()| json!({ "ok": true })));
                });
            });
        }

        // Optional bounded exit for headless CI smoke tests on macOS.
        if let Some(ms) = cli.smoke_exit_ms {
            thread::spawn(move || {
                thread::sleep(Duration::from_millis(ms));
                quit_app();
            });
        }

        set_ui_sets(vec![nsh_base::registry()]);

        let mut options = AppOptions {
            app_id: "dev.flick.app".to_owned(),
            title: "Flick".to_owned(),
            size: initial_size,
            limits: Limits::standalone(),
            data_dir: Some(data_dir.join("nsh-storage")),
            asset_base: Some(AssetBase::Directory(nsh_dir.join("assets"))),
            notifications: false,
            login_item: !cli.headless,
            activation_policy: ActivationPolicy::Accessory,
            keep_alive_on_close: true,
            headless: cli.headless,
            host: channel,
            ..AppOptions::default()
        };
        if !nsh_dir.join("assets").is_dir() {
            options.asset_base = None;
        }

        run_app(AppSource::Bundle(bundle), options)
    }
}
