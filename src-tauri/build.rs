fn main() {
    // air_invoke is the app's single bridge command. Autogenerating a permission for it lets a
    // capability allow it explicitly; only the hidden worker window (which runs on
    // youtube.com and reaches the backend through Tauri's own IPC) is granted that permission.
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["air_invoke"])),
    )
    .expect("failed to run tauri-build");
}
