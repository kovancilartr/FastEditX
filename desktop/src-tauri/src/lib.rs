use std::fs::{create_dir_all, OpenOptions};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Manager, RunEvent};

const BACKEND_PORT: u16 = 4010;
const FRONTEND_PORT: u16 = 3020;

#[derive(Default)]
struct ManagedServices {
    backend: Option<Child>,
    frontend: Option<Child>,
}

impl ManagedServices {
    fn shutdown(&mut self) {
        if let Some(mut child) = self.frontend.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        if let Some(mut child) = self.backend.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn port_is_open(port: u16) -> bool {
    TcpStream::connect_timeout(
        &format!("127.0.0.1:{}", port).parse().unwrap(),
        Duration::from_millis(200),
    )
    .is_ok()
}

fn resolve_workspace_root() -> Option<PathBuf> {
    if let Ok(env_root) = std::env::var("FASTEDITX_ROOT") {
        let p = PathBuf::from(env_root);
        if p.join("backend").exists() && p.join("frontend").exists() {
            return Some(p);
        }
    }
    if let Some(baked) = option_env!("FASTEDITX_ROOT") {
        let p = PathBuf::from(baked);
        if p.join("backend").exists() && p.join("frontend").exists() {
            return Some(p);
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        for candidate in [cwd.clone(), cwd.join(".."), cwd.join("../..")] {
            if candidate.join("backend").exists() && candidate.join("frontend").exists() {
                return Some(candidate);
            }
        }
    }
    None
}

fn enriched_path() -> String {
    let existing = std::env::var("PATH").unwrap_or_default();
    #[cfg(target_os = "macos")]
    {
        let extra = "/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin";
        if existing.is_empty() {
            extra.to_string()
        } else {
            format!("{}:{}", extra, existing)
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        existing
    }
}

fn find_node_binary() -> String {
    #[cfg(target_os = "macos")]
    {
        for candidate in ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"] {
            if Path::new(candidate).exists() {
                return candidate.to_string();
            }
        }
    }
    "node".to_string()
}

fn open_log_file(log_dir: &Path, name: &str) -> Option<(Stdio, Stdio)> {
    let _ = create_dir_all(log_dir);
    let path = log_dir.join(name);
    let file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .ok()?;
    let file_err = file.try_clone().ok()?;
    Some((Stdio::from(file), Stdio::from(file_err)))
}

fn spawn_backend(root: &Path) -> Result<Child, String> {
    let backend_dir = root.join("backend");
    let main_js = backend_dir.join("dist").join("main.js");
    if !main_js.exists() {
        return Err(format!(
            "Backend derlemesi bulunamadı ({}). Önce backend klasöründe 'npm run build' çalıştırın.",
            main_js.display()
        ));
    }

    let node_bin = find_node_binary();
    let mut cmd = Command::new(&node_bin);
    cmd.arg(&main_js)
        .current_dir(&backend_dir)
        .env("PATH", enriched_path())
        .env("NODE_ENV", "production");

    let log_dir = root.join("storage").join("logs");
    if let Some((out, err)) = open_log_file(&log_dir, "desktop-backend.log") {
        cmd.stdout(out).stderr(err);
    }

    cmd.spawn()
        .map_err(|e| format!("Backend başlatılamadı ({}): {}", node_bin, e))
}

fn spawn_frontend(root: &Path) -> Result<Child, String> {
    let frontend_dir = root.join("frontend");
    let next_bin = frontend_dir.join("node_modules").join(".bin").join("next");
    if !next_bin.exists() {
        return Err(format!(
            "Frontend Next.js bulunamadı ({}). Önce frontend klasöründe 'npm install && npm run build' çalıştırın.",
            next_bin.display()
        ));
    }

    let node_bin = find_node_binary();
    let mut cmd = Command::new(&node_bin);
    cmd.arg(&next_bin)
        .arg("start")
        .arg("-p")
        .arg(FRONTEND_PORT.to_string())
        .current_dir(&frontend_dir)
        .env("PATH", enriched_path())
        .env("NODE_ENV", "production");

    let log_dir = root.join("storage").join("logs");
    if let Some((out, err)) = open_log_file(&log_dir, "desktop-frontend.log") {
        cmd.stdout(out).stderr(err);
    }

    cmd.spawn()
        .map_err(|e| format!("Frontend başlatılamadı ({}): {}", node_bin, e))
}

fn set_splash_status(window: &tauri::WebviewWindow, msg: &str) {
    let escaped = serde_json::to_string(msg).unwrap_or_else(|_| "\"\"".to_string());
    let _ = window.eval(&format!(
        "window.__setSplashStatus && window.__setSplashStatus({});",
        escaped
    ));
}

fn set_splash_error(window: &tauri::WebviewWindow, msg: &str) {
    let escaped = serde_json::to_string(msg).unwrap_or_else(|_| "\"\"".to_string());
    let _ = window.eval(&format!(
        "window.__setSplashError && window.__setSplashError({});",
        escaped
    ));
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let services = Arc::new(Mutex::new(ManagedServices::default()));
    let services_for_setup = Arc::clone(&services);
    let services_for_exit = Arc::clone(&services);

    let app = tauri::Builder::default()
        .setup(move |app| {
            let main_window = app
                .get_webview_window("main")
                .expect("main webview window not found");
            let services_bg = Arc::clone(&services_for_setup);

            std::thread::spawn(move || {
                // Small delay so splash DOM is ready
                std::thread::sleep(Duration::from_millis(250));

                let Some(root) = resolve_workspace_root() else {
                    set_splash_error(
                        &main_window,
                        "FastEditX proje klasörü bulunamadı (FASTEDITX_ROOT).",
                    );
                    return;
                };

                // 1. Start Backend if not already listening on 4010
                if !port_is_open(BACKEND_PORT) {
                    set_splash_status(&main_window, "Backend motoru başlatılıyor (port 4010)...");
                    match spawn_backend(&root) {
                        Ok(child) => {
                            if let Ok(mut guard) = services_bg.lock() {
                                guard.backend = Some(child);
                            }
                        }
                        Err(err) => {
                            set_splash_error(&main_window, &err);
                            return;
                        }
                    }
                }

                // 2. Start Frontend if not already listening on 3020
                if !port_is_open(FRONTEND_PORT) {
                    set_splash_status(&main_window, "Kurgu arayüzü hazırlanıyor (port 3020)...");
                    match spawn_frontend(&root) {
                        Ok(child) => {
                            if let Ok(mut guard) = services_bg.lock() {
                                guard.frontend = Some(child);
                            }
                        }
                        Err(err) => {
                            set_splash_error(&main_window, &err);
                            return;
                        }
                    }
                }

                // 3. Wait until both ports are accepting connections
                let start = Instant::now();
                let timeout = Duration::from_secs(30);
                while start.elapsed() < timeout {
                    if port_is_open(BACKEND_PORT) && port_is_open(FRONTEND_PORT) {
                        set_splash_status(&main_window, "Stüdyo açılıyor...");
                        std::thread::sleep(Duration::from_millis(250));
                        let _ = main_window.eval(&format!(
                            "window.location.replace('http://localhost:{}');",
                            FRONTEND_PORT
                        ));
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(250));
                }

                set_splash_error(
                    &main_window,
                    "Sunucular 30 saniye içinde yanıt vermedi. Lütfen storage/logs/desktop-*.log dosyalarını kontrol edin.",
                );
            });

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building FastEditX desktop app");

    app.run(move |_app_handle, event| {
        if let RunEvent::Exit = event {
            if let Ok(mut guard) = services_for_exit.lock() {
                guard.shutdown();
            }
        }
    });
}
