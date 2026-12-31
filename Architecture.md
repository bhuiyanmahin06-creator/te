# Project Architecture: All-in-One Windows Text Expander & Productivity Suite (v1.0 Production)

## 1. Overview & Environment Strategy
- **Framework:** Tauri v2 (Rust Backend + React TypeScript Frontend).
- **Development Environment:** GitHub Codespaces (Linux) for UI, SQLite logic, and cross-platform compilation checks (`cargo check`).
- **Build & Target Environment:** Windows 10/11 (x64) via GitHub Actions CI/CD (`windows-latest` runner) producing `.msi` and `.exe` (NSIS) installers as downloadable workflow artifacts.
- **Cross-Platform Guarding:** All Windows-specific OS calls (`windows` crate, `SetWindowsHookExW`, `SendInput`, `GetForegroundWindow`) MUST be isolated in `src-tauri/src/hook_win.rs` behind `#[cfg(target_os = "windows")]`, with safe fallback stubs in `src-tauri/src/hook_stub.rs` for `#[cfg(not(target_os = "windows"))]`.

## 2. Tech Stack & Plugins
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons (Dark/Light mode).
- **Backend:** Rust (Tauri v2), `reqwest` (for Gumroad license API), `tokio`.
- **Tauri v2 Plugins:**
- `tauri-plugin-sql` (with `sqlite` feature)
- `tauri-plugin-global-shortcut`
- `tauri-plugin-autostart`
- `tauri-plugin-dialog` & `tauri-plugin-fs` (for JSON backup/restore)
- **Capabilities (`src-tauri/capabilities/default.json`):** MUST explicitly grant permissions for `sql:default`, `global-shortcut:default`, `autostart:default`, `dialog:default`, `fs:default`, `core:window:default`, and `core:tray:default` across all window labels (`main`, `quick-search`, `fill-in-form`).

## 3. Folder Structure
```text
/
├── .github/workflows/build-windows.yml # Automated Windows .exe/.msi builder + artifact uploader
├── src/ # React Frontend
│ ├── components/
│ │ ├── Sidebar.tsx # Folders, Tags, Navigation
│ │ ├── SnippetEditor.tsx # Trigger, Content, Variables helper
│ │ ├── QuickSearchModal.tsx # Spotlight-style Ctrl+Shift+Space popup
│ │ ├── FillInFormModal.tsx # Dynamic {form:...} popup window
│ │ ├── ClipboardHistory.tsx # Built-in smart clipboard manager
│ │ ├── StatsDashboard.tsx # Characters & time saved analytics
│ │ └── LicenseModal.tsx # Trial counter & Gumroad License activation
│ ├── lib/
│ │ ├── config.ts # App constants & Gumroad Product ID
│ │ ├── db.ts # SQLite queries & schema initialization
│ │ └── variables.ts # Parser for {date}, {time}, {date+Nd}, {clipboard}, {cursor}
│ └── App.tsx
├── src-tauri/ # Rust Backend
│ ├── capabilities/
│ │ └── default.json # Tauri v2 ACL permissions for all windows
│ ├── icons/ # Valid 32x32.png, 128x128.png, icon.ico
│ ├── src/
│ │ ├── main.rs
│ │ ├── lib.rs # Tauri commands, Tray, Global Shortcuts, License HTTP check
│ │ ├── hook_win.rs # #[cfg(target_os = "windows")] Keyboard hook, Focus manager & Unicode paste
│ │ └── hook_stub.rs # #[cfg(not(target_os = "windows"))] Linux Codespace safe stub
│ ├── Cargo.toml
│ └── tauri.conf.json
└── ARCHITECTURE.md
```

## 4. Database Schema (SQLite)
1. `folders`: `id (TEXT PK)`, `name (TEXT)`, `color (TEXT)`, `created_at (INTEGER)`
2. `snippets`: `id (TEXT PK)`, `folder_id (TEXT)`, `title (TEXT)`, `trigger (TEXT UNIQUE)`, `content (TEXT)`, `usage_count (INTEGER)`, `created_at (INTEGER)`
3. `clipboard_history`: `id (TEXT PK)`, `content (TEXT)`, `pinned (INTEGER)`, `created_at (INTEGER)`
4. `app_settings`: `key (TEXT PK)`, `value (TEXT)` (Stores `trial_count`, `is_licensed`, `license_key`, `hotkey`, `total_chars_saved`, `is_paused`).

## 5. Safe Text Expansion & Focus Restoration Pipeline (Windows)
1. `hook_win.rs` runs `SetWindowsHookExW(WH_KEYBOARD_LL)` on a dedicated thread. It MUST ignore synthetic events where `(kb_struct.flags.0 & LLKHF_INJECTED.0) != 0` to prevent infinite loops.
2. Maintains a 32-character rolling buffer (cleared on `Enter`, `Tab`, `Esc`, `Arrow keys`, or mouse clicks).
3. When buffer ends with an active `trigger` (and `is_paused == false`):
- Save target `HWND` via `GetForegroundWindow()`.
- Send `N` backspaces (`N = trigger.chars().count()`).
- If snippet contains `{form:...}`, show `fill-in-form` window; on submit, hide window, call `SetForegroundWindow(saved_hwnd)`, sleep 80ms, then inject text.
- Resolve variables (`{date}`, `{time}`, `{date+7d}`, `{clipboard}`).
- **Unicode Bangla Safe Injection:** Backup current clipboard -> Set new Unicode text (`CF_UNICODETEXT`) -> Simulate `Ctrl+V` via `SendInput` -> If `{cursor}` exists, simulate required `Left Arrow` presses -> Restore original clipboard after 150ms.