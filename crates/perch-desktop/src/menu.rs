//! Native app menu, shared with the hidden keyboard probe. Deliberately excludes Close Window:
//! Close Tab owns its configured key across main and page WKWebViews. The red button still
//! closes the window, and Cmd+Q quits. Storage… opens the web's Storage popup (`StorageDialog.tsx`).

/// The app menu's Storage… item.
#[cfg(target_os = "macos")]
pub const STORAGE_ID: &str = "perch-storage";

/// Storage… was chosen: the main page opens its Storage popup.
#[cfg(target_os = "macos")]
pub fn on_menu_event(app: &tauri::AppHandle, event: &tauri::menu::MenuEvent) {
    use tauri::Manager;
    if event.id().as_ref() == STORAGE_ID {
        if let Some(main) = app.get_webview("main") {
            let _ = main.eval("window.dispatchEvent(new CustomEvent('perch:open-storage'))");
        }
    }
}

#[cfg(target_os = "macos")]
pub fn app_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem as P, Submenu};
    crate::shortcuts::install(app);
    let sep = || P::separator(app);
    Menu::with_items(
        app,
        &[
            &Submenu::with_items(
                app,
                "perch",
                true,
                &[
                    &P::about(app, None, None)?,
                    &MenuItem::with_id(app, STORAGE_ID, "Storage…", true, None::<&str>)?,
                    &sep()?,
                    &P::services(app, None)?,
                    &sep()?,
                    &P::hide(app, None)?,
                    &P::hide_others(app, None)?,
                    &P::show_all(app, None)?,
                    &sep()?,
                    &P::quit(app, None)?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Edit",
                true,
                &[
                    &P::undo(app, None)?,
                    &P::redo(app, None)?,
                    &sep()?,
                    &P::cut(app, None)?,
                    &P::copy(app, None)?,
                    &P::paste(app, None)?,
                    &P::select_all(app, None)?,
                ],
            )?,
            &crate::browser::file_menu(app)?,
            &Submenu::with_items(app, "View", true, &[&P::fullscreen(app, None)?])?,
            &Submenu::with_items(
                app,
                "Window",
                true,
                &[&P::minimize(app, None)?, &P::maximize(app, None)?],
            )?,
        ],
    )
}
