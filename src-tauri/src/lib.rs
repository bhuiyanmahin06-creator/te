#[cfg(target_os = "windows")]
use hook_win as engine;
#[cfg(not(target_os = "windows"))]
use hook_stub as engine;

#[cfg(target_os = "windows")]
mod hook_win;
#[cfg(not(target_os = "windows"))]
mod hook_stub;

use serde::{Deserialize, Serialize};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::ManagerExt;

#[derive(Debug, Deserialize)]
struct GumroadLicenseResponse {
    success: bool,
    purchase: Option<GumroadPurchase>,
}

#[derive(Debug, Deserialize)]
struct GumroadPurchase {
    refunded: Option<bool>,
    chargebacked: Option<bool>,
}

#[tauri::command]
async fn verify_gumroad_license(
    product_id: String,
    license_key: String,
) -> Result<bool, String> {
    let response = reqwest::Client::new()
        .post("https://api.gumroad.com/v2/licenses/verify")
        .form(&[
            ("product_id", product_id),
            ("license_key", license_key),
            ("increment_uses_count", "false".to_string()),
        ])
        .send()
        .await
        .map_err(|error| format!("License verification request failed: {error}"))?;

    let status = response.status();
    if !status.is_success() {
        return Err(format!("License verification failed with HTTP status {status}"));
    }

    let payload: GumroadLicenseResponse = response
        .json()
        .await
        .map_err(|error| format!("Invalid Gumroad license response: {error}"))?;

    let purchase_is_valid = payload
        .purchase
        .as_ref()
        .map_or(false, |purchase| {
            purchase.refunded != Some(true) && purchase.chargebacked != Some(true)
        });

    Ok(payload.success && purchase_is_valid)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnippetItem {
    pub id: String,
    pub folder_id: String,
    pub title: String,
    pub trigger: String,
    pub content: String,
    pub usage_count: i64,
    pub created_at: i64,
}

#[tauri::command]
fn sync_snippets_to_engine(snippets: Vec<SnippetItem>, is_paused: bool) -> Result<(), String> {
    engine::sync_snippets(snippets, is_paused);
    Ok(())
}

#[tauri::command]
fn capture_active_window() -> Result<(), String> {
    engine::capture_active_window();
    Ok(())
}

#[tauri::command]
fn inject_text_to_target(
    text: String,
    cursor_offset: usize,
    restore_focus: bool,
) -> Result<(), String> {
    engine::inject_text_to_target(text, cursor_offset, restore_focus)
}

#[tauri::command]
fn set_expansion_paused(paused: bool) -> Result<bool, String> {
    engine::set_paused(paused);
    Ok(paused)
}

#[tauri::command]
fn toggle_quick_search(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("quick-search") {
        let visible = window.is_visible().unwrap_or(false);
        if visible {
            let _ = window.hide();
        } else {
            engine::capture_active_window();
            let _ = window.center();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
    Ok(())
}

fn show_main_dashboard(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn pause_menu_label(is_paused: bool) -> &'static str {
    if is_paused {
        "Resume Expansion"
    } else {
        "Pause Expansion"
    }
}

fn build_system_tray(app: &tauri::App) -> tauri::Result<()> {
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);

    let open_dashboard =
        MenuItem::with_id(app, "open_dashboard", "Open Dashboard", true, None::<&str>)?;
    let quick_search = MenuItem::with_id(
        app,
        "quick_search",
        "Quick Search (Ctrl+Shift+Space)",
        true,
        None::<&str>,
    )?;
    let toggle_pause = MenuItem::with_id(
        app,
        "toggle_pause",
        pause_menu_label(engine::is_paused()),
        true,
        None::<&str>,
    )?;
    let toggle_autostart = CheckMenuItem::with_id(
        app,
        "toggle_autostart",
        "Start with Windows",
        true,
        autostart_enabled,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &open_dashboard,
            &quick_search,
            &toggle_pause,
            &toggle_autostart,
            &separator,
            &quit,
        ],
    )?;

    let pause_item_handle = toggle_pause.clone();
    let autostart_item_handle = toggle_autostart.clone();

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("TypeFlow — Text Expander")
        .show_menu_on_left_click(false)
        .on_menu_event(move |app_handle, event| match event.id().as_ref() {
            "open_dashboard" => {
                show_main_dashboard(app_handle);
            }
            "quick_search" => {
                engine::capture_active_window();
                if let Some(win) = app_handle.get_webview_window("quick-search") {
                    let _ = app_handle.emit_to("quick-search", "quick-search-refresh", ());
                    let _ = win.center();
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            }
            "toggle_pause" => {
                let next_paused = !engine::is_paused();
                engine::set_paused(next_paused);
                let _ = pause_item_handle.set_text(pause_menu_label(next_paused));
                let _ = app_handle.emit("expansion-paused-changed", next_paused);
            }
            "toggle_autostart" => {
                let manager = app_handle.autolaunch();
                let currently_enabled = manager.is_enabled().unwrap_or(false);
                let next_enabled = !currently_enabled;
                let result = if next_enabled {
                    manager.enable()
                } else {
                    manager.disable()
                };
                if result.is_ok() {
                    let _ = autostart_item_handle.set_checked(next_enabled);
                } else {
                    let _ = autostart_item_handle.set_checked(currently_enabled);
                }
            }
            "quit" => {
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_dashboard(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    let tray = builder.build(app)?;
    app.manage(tray);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            sync_snippets_to_engine,
            capture_active_window,
            inject_text_to_target,
            set_expansion_paused,
            toggle_quick_search,
            verify_gumroad_license,
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .setup(|app| {
            build_system_tray(app)?;
            let handle = app.handle().clone();
            engine::start_hook(handle.clone());
            engine::start_clipboard_watcher(handle);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
