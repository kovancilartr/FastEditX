fn main() {
    // Bake workspace root path at build time so the macOS .app works even from /Applications
    if let Ok(manifest_dir) = std::env::var("CARGO_MANIFEST_DIR") {
        let p = std::path::PathBuf::from(manifest_dir);
        if let Some(desktop_dir) = p.parent() {
            if let Some(root_dir) = desktop_dir.parent() {
                println!("cargo:rustc-env=FASTEDITX_ROOT={}", root_dir.display());
            }
        }
    }
    tauri_build::build()
}
