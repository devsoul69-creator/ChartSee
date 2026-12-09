#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::{Manager, RunEvent};
use std::process::{Child, Command};
use std::sync::Mutex;
use std::path::PathBuf;

struct BackendState { child: Mutex<Option<Child>> }

fn candidates() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = Vec::new();
    // 1. Installed app: resource_dir/bin/...
    if let Ok(res) = std::env::current_dir() {
        v.push(res.join("src-tauri/bin/private-terminal-backend.exe"));
        v.push(res.join("bin/private-terminal-backend.exe"));
    }
    // 2. Next to the ChartSee.exe itself (target/release/chartsee.exe -> target/release/bin/...)
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            v.push(dir.join("bin/private-terminal-backend.exe"));
            v.push(dir.join("private-terminal-backend.exe"));
            v.push(dir.join("resources/bin/private-terminal-backend.exe"));
            v.push(dir.join("resources").join("bin/private-terminal-backend.exe"));
            // dev: target/release/chartsee.exe -> src-tauri/bin/...
            v.push(dir.join("..").join("bin/private-terminal-backend.exe"));
            v.push(dir.join("..").join("..").join("bin/private-terminal-backend.exe"));
            // dev: C:\chartsee\src-tauri\target\release -> C:\chartsee\src-tauri\bin
            v.push(dir.join("..").join("..").join("src-tauri/bin/private-terminal-backend.exe"));
        }
    }
    // 3. Tauri resource_dir (installed NSIS)
    // filled in start_backend below, not here
    v
}

fn start_backend(app: &tauri::AppHandle) -> Option<Child> {
    let mut tries: Vec<PathBuf> = candidates();
    if let Ok(res) = app.path().resource_dir() {
        tries.insert(0, res.join("bin").join("private-terminal-backend.exe"));
        tries.insert(1, res.join("private-terminal-backend.exe"));
        // resources are often at <install>/resources/bin/...
        tries.insert(2, res.join("resources").join("bin").join("private-terminal-backend.exe"));
    }
    // Also try CWD-relative (when launched from C:\chartsee)
    if let Ok(cwd) = std::env::current_dir() {
        tries.push(cwd.join("src-tauri/bin/private-terminal-backend.exe"));
        tries.push(cwd.join("dist/private-terminal-backend.exe"));
    }
    for exe in &tries {
        if exe.exists() {
            eprintln!("[ChartSee] Starting backend: {:?}", exe);
            // Run backend with its folder as CWD so it can find .env / data/
            let workdir = exe.parent().map(|p| p.to_path_buf()).unwrap_or_default();
            // If exe is in src-tauri/bin, project root is ../../ (C:\chartsee) - use that as CWD so .env is found
            let mut cwd = workdir.clone();
            if workdir.ends_with("src-tauri/bin") || workdir.ends_with("bin") {
                if let Some(parent) = workdir.parent().and_then(|p| p.parent()) {
                    // src-tauri/bin -> C:\chartsee, bin -> install dir
                    if parent.join(".env").exists() || parent.join("server").exists() {
                        cwd = parent.to_path_buf();
                    }
                }
            }
            // FIX: backend must NOT run with CWD = Program Files (PermissionError on data/). Use %APPDATA%/ChartSee as CWD so DB + .env are writable.
            let appdata = std::env::var("APPDATA").unwrap_or_else(|_| std::env::var("LOCALAPPDATA").unwrap_or_default());
            let writable = if !appdata.is_empty() { std::path::PathBuf::from(&appdata).join("ChartSee") } else { cwd.clone() };
            let _ = std::fs::create_dir_all(&writable);
            let r = Command::new(exe).arg("--host").arg("127.0.0.1").arg("--port").arg("8000").current_dir(&writable).env("CHARTSEE_DATA_DIR", &writable).spawn();
            match r {
                Ok(child) => { eprintln!("[ChartSee] Backend started, CWD={:?}", cwd); return Some(child); }
                Err(e) => { eprintln!("[ChartSee] Failed to start backend {:?}: {}", exe, e); continue; }
            }
        }
    }
    eprintln!("[ChartSee] Backend sidecar NOT found. Tried: {:?}", tries);
    eprintln!("[ChartSee] Run manually: python -m server.main  (from C:\\chartsee) then reopen ChartSee");
    None
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let child = start_backend(app.handle());
            app.manage(BackendState { child: Mutex::new(child) });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let RunEvent::ExitRequested { .. } = event {
                if let Some(state) = app.try_state::<BackendState>() {
                    if let Ok(mut guard) = state.child.lock() {
                        if let Some(mut child) = guard.take() { let _ = child.kill(); }
                    }
                }
            }
        });
}
