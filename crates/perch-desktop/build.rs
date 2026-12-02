fn main() {
    // An app manifest makes each app command a permission (`allow-open-external`, …), which
    // capabilities/main.json grants to the loopback UI origin (remote origins need one).
    // Keep this list in step with `generate_handler!` in src/main.rs.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "open_external",
            "open_ready",
            "set_traffic_lights",
            "capture_window",
            "open_in_default_app",
            "reveal_in_finder",
            "file_link_path",
            "notify_session",
            "notification_status",
            "notification_request_permission",
            "notification_open_settings",
            "permissions_status",
            "permissions_allow",
            "permissions_verify",
            "permissions_restart_host",
            "browser_show",
            "browser_hide",
            "browser_focus",
            "browser_close",
            "browser_go",
            "browser_action",
            "browser_url",
            "browser_info",
            "browser_shortcuts",
            "browser_status",
            "browser_find",
            "browser_download",
            "browser_appearance",
            "browser_clear_data",
            "browser_remove_profile",
        ]),
    ))
    .expect("failed to run tauri-build")
}
