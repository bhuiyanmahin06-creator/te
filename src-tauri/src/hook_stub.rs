use std::sync::atomic::{AtomicBool, Ordering};

use tauri::AppHandle;

use crate::SnippetItem;

static IS_PAUSED: AtomicBool = AtomicBool::new(false);

pub fn start_hook(_app: AppHandle) {
    // Safe no-op stub for non-Windows environments (Linux Codespaces / macOS).
}

pub fn start_clipboard_watcher(_app: AppHandle) {
    // Safe no-op stub for non-Windows environments (Linux Codespaces / macOS).
}

pub fn sync_snippets(_snippets: Vec<SnippetItem>, is_paused: bool) {
    IS_PAUSED.store(is_paused, Ordering::SeqCst);
}

pub fn set_paused(paused: bool) {
    IS_PAUSED.store(paused, Ordering::SeqCst);
}

pub fn is_paused() -> bool {
    IS_PAUSED.load(Ordering::SeqCst)
}

pub fn capture_active_window() {
    // Safe no-op stub for non-Windows environments.
}

pub fn inject_text_to_target(
    _text: String,
    _cursor_offset: usize,
    _restore_focus: bool,
) -> Result<(), String> {
    // Safe no-op stub for non-Windows environments.
    Ok(())
}
