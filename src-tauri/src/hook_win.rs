use std::ffi::c_void;
use std::mem::size_of;
use std::ptr::copy_nonoverlapping;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{HANDLE, HGLOBAL, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardSequenceNumber, OpenClipboard,
    SetClipboardData,
};
use windows::Win32::System::Memory::{
    GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetKeyboardState, SendInput, ToUnicode, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT,
    KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_BACK, VK_CONTROL, VK_DOWN, VK_ESCAPE,
    VK_LEFT, VK_RETURN, VK_RIGHT, VK_TAB, VK_UP, VK_V,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetForegroundWindow, GetMessageW, SetForegroundWindow,
    SetWindowsHookExW, TranslateMessage, UnhookWindowsHookEx, HHOOK, KBDLLHOOKSTRUCT,
    LLKHF_INJECTED, MSG, WH_KEYBOARD_LL, WM_KEYDOWN, WM_SYSKEYDOWN,
};

use crate::SnippetItem;

const CF_UNICODETEXT: u32 = 13;
const ROLLING_BUFFER_MAX: usize = 32;
const CLIPBOARD_POLL_MS: u64 = 800;
const FOCUS_RESTORE_DELAY_MS: u64 = 80;
const CLIPBOARD_RESTORE_DELAY_MS: u64 = 150;

static IS_PAUSED: AtomicBool = AtomicBool::new(false);
static SAVED_HWND: AtomicIsize = AtomicIsize::new(0);
static INTERNAL_CLIPBOARD_OPS: AtomicUsize = AtomicUsize::new(0);
static LAST_CLIPBOARD_SEQ: AtomicU32 = AtomicU32::new(0);
static HOOK_STARTED: AtomicBool = AtomicBool::new(false);
static WATCHER_STARTED: AtomicBool = AtomicBool::new(false);

static APP_HANDLE: OnceLock<Mutex<Option<AppHandle>>> = OnceLock::new();
static SNIPPETS: OnceLock<Mutex<Vec<SnippetItem>>> = OnceLock::new();
static ROLLING_BUFFER: OnceLock<Mutex<String>> = OnceLock::new();
static LAST_EMITTED_CLIP: OnceLock<Mutex<String>> = OnceLock::new();

#[derive(Debug, Clone, Serialize)]
struct ClipboardChangedPayload {
    content: String,
    timestamp: u64,
}

fn app_handle_cell() -> &'static Mutex<Option<AppHandle>> {
    APP_HANDLE.get_or_init(|| Mutex::new(None))
}

fn snippets_cell() -> &'static Mutex<Vec<SnippetItem>> {
    SNIPPETS.get_or_init(|| Mutex::new(Vec::new()))
}

fn buffer_cell() -> &'static Mutex<String> {
    ROLLING_BUFFER.get_or_init(|| Mutex::new(String::with_capacity(ROLLING_BUFFER_MAX)))
}

fn last_clip_cell() -> &'static Mutex<String> {
    LAST_EMITTED_CLIP.get_or_init(|| Mutex::new(String::new()))
}

fn emit_event<S: Serialize + Clone>(event: &str, payload: S) {
    if let Ok(guard) = app_handle_cell().lock() {
        if let Some(app) = guard.as_ref() {
            let _ = app.emit(event, payload);
        }
    }
}

fn current_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn clear_buffer() {
    if let Ok(mut buf) = buffer_cell().lock() {
        buf.clear();
    }
}

fn trim_buffer_to_limit(buf: &mut String) {
    let count = buf.chars().count();
    if count > ROLLING_BUFFER_MAX {
        let drop_count = count - ROLLING_BUFFER_MAX;
        if let Some((byte_idx, _)) = buf.char_indices().nth(drop_count) {
            buf.drain(..byte_idx);
        }
    }
}

fn find_matching_snippet(buffer: &str) -> Option<SnippetItem> {
    let guard = snippets_cell().lock().ok()?;
    guard
        .iter()
        .find(|item| !item.trigger.is_empty() && buffer.ends_with(&item.trigger))
        .cloned()
}

fn make_key_input(vk: VIRTUAL_KEY, key_up: bool) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: if key_up {
                    KEYEVENTF_KEYUP
                } else {
                    KEYBD_EVENT_FLAGS(0)
                },
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }
}

fn send_keystrokes(inputs: &[INPUT]) {
    if inputs.is_empty() {
        return;
    }
    unsafe {
        let _ = SendInput(inputs, size_of::<INPUT>() as i32);
    }
}

fn send_backspaces(count: usize) {
    if count == 0 {
        return;
    }
    let mut inputs = Vec::with_capacity(count * 2);
    for _ in 0..count {
        inputs.push(make_key_input(VK_BACK, false));
        inputs.push(make_key_input(VK_BACK, true));
    }
    send_keystrokes(&inputs);
}

fn send_ctrl_v() {
    let inputs = [
        make_key_input(VK_CONTROL, false),
        make_key_input(VK_V, false),
        make_key_input(VK_V, true),
        make_key_input(VK_CONTROL, true),
    ];
    send_keystrokes(&inputs);
}

fn send_left_arrows(count: usize) {
    if count == 0 {
        return;
    }
    let mut inputs = Vec::with_capacity(count * 2);
    for _ in 0..count {
        inputs.push(make_key_input(VK_LEFT, false));
        inputs.push(make_key_input(VK_LEFT, true));
    }
    send_keystrokes(&inputs);
}

fn open_clipboard_with_retry() -> Result<(), String> {
    for attempt in 0..5 {
        let opened = unsafe { OpenClipboard(HWND(std::ptr::null_mut())) };
        if opened.is_ok() {
            return Ok(());
        }
        if attempt < 4 {
            thread::sleep(Duration::from_millis(15));
        }
    }
    Err("Failed to open Windows clipboard after retries".to_string())
}

fn read_clipboard_unicode() -> Option<String> {
    open_clipboard_with_retry().ok()?;
    let result = (|| -> Option<String> {
        unsafe {
            let handle = GetClipboardData(CF_UNICODETEXT).ok()?;
            if handle.0.is_null() {
                return None;
            }
            let hglobal = HGLOBAL(handle.0);
            let ptr = GlobalLock(hglobal) as *const u16;
            if ptr.is_null() {
                return None;
            }
            let size_bytes = GlobalSize(hglobal);
            let max_units = size_bytes / size_of::<u16>();
            let slice = std::slice::from_raw_parts(ptr, max_units);
            let len = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
            let text = String::from_utf16_lossy(&slice[..len]);
            let _ = GlobalUnlock(hglobal);
            Some(text)
        }
    })();
    unsafe {
        let _ = CloseClipboard();
    }
    result
}

fn write_clipboard_unicode(text: &str) -> Result<(), String> {
    open_clipboard_with_retry()?;
    let write_res = (|| -> Result<(), String> {
        let mut utf16: Vec<u16> = text.encode_utf16().collect();
        utf16.push(0);
        let byte_len = utf16.len() * size_of::<u16>();

        unsafe {
            EmptyClipboard().map_err(|e| format!("EmptyClipboard failed: {e}"))?;
            let hglobal = GlobalAlloc(GMEM_MOVEABLE, byte_len)
                .map_err(|e| format!("GlobalAlloc failed: {e}"))?;
            let ptr = GlobalLock(hglobal) as *mut u16;
            if ptr.is_null() {
                return Err("GlobalLock returned null pointer".to_string());
            }
            copy_nonoverlapping(utf16.as_ptr(), ptr, utf16.len());
            let _ = GlobalUnlock(hglobal);

            // Windows takes ownership of hglobal on success.
            SetClipboardData(CF_UNICODETEXT, HANDLE(hglobal.0))
                .map_err(|e| format!("SetClipboardData failed: {e}"))?;
        }
        Ok(())
    })();

    unsafe {
        let _ = CloseClipboard();
    }
    if write_res.is_ok() {
        let seq = unsafe { GetClipboardSequenceNumber() };
        LAST_CLIPBOARD_SEQ.store(seq, Ordering::SeqCst);
    }
    write_res
}

fn translate_virtual_key(vk_code: u32, scan_code: u32) -> Option<String> {
    let mut keyboard_state = [0u8; 256];
    let mut output_buf = [0u16; 8];
    unsafe {
        if GetKeyboardState(&mut keyboard_state).is_err() {
            return None;
        }
        let len = ToUnicode(vk_code, scan_code, Some(&keyboard_state), &mut output_buf, 0);
        if len > 0 {
            let text = String::from_utf16_lossy(&output_buf[..len as usize]);
            if !text.is_empty() && !text.chars().any(|c| c.is_control()) {
                return Some(text);
            }
        }
    }
    None
}

unsafe extern "system" fn keyboard_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 && lparam.0 != 0 {
        let msg_type = wparam.0 as u32;
        if msg_type == WM_KEYDOWN || msg_type == WM_SYSKEYDOWN {
            let kb_struct = &*(lparam.0 as *const KBDLLHOOKSTRUCT);

            // Critical loop prevention: ignore synthetic/injected keystrokes.
            if (kb_struct.flags.0 & LLKHF_INJECTED.0) != 0 {
                return CallNextHookEx(HHOOK(std::ptr::null_mut()), code, wparam, lparam);
            }

            let vk = VIRTUAL_KEY(kb_struct.vkCode as u16);

            if matches!(
                vk,
                VK_RETURN | VK_TAB | VK_ESCAPE | VK_LEFT | VK_RIGHT | VK_UP | VK_DOWN
            ) {
                clear_buffer();
            } else if vk == VK_BACK {
                if let Ok(mut buf) = buffer_cell().lock() {
                    buf.pop();
                }
            } else if !IS_PAUSED.load(Ordering::SeqCst) {
                if let Some(ch) = translate_virtual_key(kb_struct.vkCode, kb_struct.scanCode) {
                    let matched = {
                        if let Ok(mut buf) = buffer_cell().lock() {
                            buf.push_str(&ch);
                            trim_buffer_to_limit(&mut buf);
                            let hit = find_matching_snippet(&buf);
                            if hit.is_some() {
                                buf.clear();
                            }
                            hit
                        } else {
                            None
                        }
                    };

                    if let Some(snippet) = matched {
                        capture_active_window();
                        let backspace_count = snippet.trigger.chars().count();
                        thread::spawn(move || {
                            // Small yield allows the final keystroke to reach the target window before erasing.
                            thread::sleep(Duration::from_millis(10));
                            send_backspaces(backspace_count);
                            emit_event("trigger-matched", snippet);
                        });
                    }
                }
            }
        }
    }

    CallNextHookEx(HHOOK(std::ptr::null_mut()), code, wparam, lparam)
}

pub fn start_hook(app: AppHandle) {
    if let Ok(mut slot) = app_handle_cell().lock() {
        *slot = Some(app);
    }

    if HOOK_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }

    thread::spawn(|| unsafe {
        let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), None, 0);
        let Ok(hhook) = hook else {
            HOOK_STARTED.store(false, Ordering::SeqCst);
            return;
        };

        let mut msg = MSG::default();
        loop {
            let status = GetMessageW(&mut msg, HWND(std::ptr::null_mut()), 0, 0);
            if status.0 <= 0 {
                break;
            }
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        let _ = UnhookWindowsHookEx(hhook);
        HOOK_STARTED.store(false, Ordering::SeqCst);
    });
}

pub fn start_clipboard_watcher(app: AppHandle) {
    if let Ok(mut slot) = app_handle_cell().lock() {
        *slot = Some(app);
    }

    if WATCHER_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }

    let initial_seq = unsafe { GetClipboardSequenceNumber() };
    LAST_CLIPBOARD_SEQ.store(initial_seq, Ordering::SeqCst);

    thread::spawn(|| loop {
        thread::sleep(Duration::from_millis(CLIPBOARD_POLL_MS));
        let current_seq = unsafe { GetClipboardSequenceNumber() };
        let prev_seq = LAST_CLIPBOARD_SEQ.load(Ordering::SeqCst);

        if current_seq == prev_seq {
            continue;
        }
        LAST_CLIPBOARD_SEQ.store(current_seq, Ordering::SeqCst);

        if INTERNAL_CLIPBOARD_OPS.load(Ordering::SeqCst) > 0 {
            continue;
        }

        if let Some(content) = read_clipboard_unicode() {
            if content.trim().is_empty() {
                continue;
            }
            let should_emit = if let Ok(mut last) = last_clip_cell().lock() {
                if *last == content {
                    false
                } else {
                    *last = content.clone();
                    true
                }
            } else {
                false
            };

            if should_emit {
                emit_event(
                    "clipboard-changed",
                    ClipboardChangedPayload {
                        content,
                        timestamp: current_epoch_ms(),
                    },
                );
            }
        }
    });
}

pub fn sync_snippets(mut snippets: Vec<SnippetItem>, is_paused: bool) {
    // Sort longest trigger first so specific triggers match before shorter suffixes.
    snippets.sort_by(|a, b| b.trigger.chars().count().cmp(&a.trigger.chars().count()));
    if let Ok(mut guard) = snippets_cell().lock() {
        *guard = snippets;
    }
    IS_PAUSED.store(is_paused, Ordering::SeqCst);
}

pub fn set_paused(paused: bool) {
    IS_PAUSED.store(paused, Ordering::SeqCst);
    if paused {
        clear_buffer();
    }
}

pub fn is_paused() -> bool {
    IS_PAUSED.load(Ordering::SeqCst)
}

pub fn capture_active_window() {
    let hwnd = unsafe { GetForegroundWindow() };
    SAVED_HWND.store(hwnd.0 as isize, Ordering::SeqCst);
}

pub fn inject_text_to_target(
    text: String,
    cursor_offset: usize,
    restore_focus: bool,
) -> Result<(), String> {
    INTERNAL_CLIPBOARD_OPS.fetch_add(1, Ordering::SeqCst);

    if restore_focus {
        let raw = SAVED_HWND.load(Ordering::SeqCst);
        if raw != 0 {
            let target = HWND(raw as *mut c_void);
            unsafe {
                let _ = SetForegroundWindow(target);
            }
            thread::sleep(Duration::from_millis(FOCUS_RESTORE_DELAY_MS));
        }
    }

    let previous_clipboard = read_clipboard_unicode();

    if let Err(err) = write_clipboard_unicode(&text) {
        INTERNAL_CLIPBOARD_OPS.fetch_sub(1, Ordering::SeqCst);
        return Err(err);
    }

    send_ctrl_v();

    if cursor_offset > 0 {
        thread::sleep(Duration::from_millis(20));
        send_left_arrows(cursor_offset);
    }

    // Restore original clipboard contents after 150ms without triggering clipboard-changed.
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(CLIPBOARD_RESTORE_DELAY_MS));
        if let Some(orig) = previous_clipboard {
            let _ = write_clipboard_unicode(&orig);
        }
        let seq = unsafe { GetClipboardSequenceNumber() };
        LAST_CLIPBOARD_SEQ.store(seq, Ordering::SeqCst);
        INTERNAL_CLIPBOARD_OPS.fetch_sub(1, Ordering::SeqCst);
    });

    Ok(())
}
