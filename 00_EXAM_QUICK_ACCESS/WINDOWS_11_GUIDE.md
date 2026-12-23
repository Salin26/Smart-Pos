# Windows 11 Guide — `00_EXAM_QUICK_ACCESS`

This guide explains how to verify and (if needed) repair the **70 symbolic link + `.cmd` launcher pairs** inside `00_EXAM_QUICK_ACCESS/` on **Windows 11**.

All 9 existing `README.md` guides, all 70 relative symbolic links, and your application source code, `package.json`, configuration files, migrations, and database remain untouched.

---

## 1. Linux-Verified vs. Windows-11-Tested Status

| Check | Status | Notes |
| --- | --- | --- |
| 70 relative symlinks exist, non-broken, point to original inode (`same_inode: true`) | **Verified (Linux)** | 0 broken symlinks, 0 copied source files |
| 70 `.cmd` launchers paired with all 70 symlinks (68 files + 2 folders) | **Verified (Linux)** | CRLF line endings, quoted paths, `goto`-based error handling |
| 9 existing `README.md` guides and 79 relative Markdown links | **Verified (Linux)** | Preserved unmodified |
| VS Code `code` CLI availability | **Not available (Linux)** | Must be verified on your Windows 11 PC |
| `.cmd` double-click launch into VS Code | **Requires Windows 11 test** | Linux container cannot execute `cmd.exe` or VS Code |
| NTFS relative symbolic links surviving download/unzip | **Requires Windows 11 test** | Some ZIP tools flatten Linux symlinks into short text stubs |
| `verify_windows_shortcuts.ps1` & `repair_windows_symlinks.ps1` execution | **Requires Windows 11 test** | PowerShell (`pwsh`) is not installed in this Linux container |

---

## 2. Windows 11 Symlink Requirement (Developer Mode or Administrator)

Windows 11 **blocks creating NTFS symbolic links** for standard users unless **one** of these is enabled:

- **Option A (Recommended — permanent, no admin prompt needed):**  
  Open **Settings → System → For developers → Developer Mode → ON**.
- **Option B (Temporary — per session):**  
  Right-click **PowerShell** (or Windows Terminal) → **Run as administrator**.

> You do **not** need Administrator permission just to double-click the `.cmd` launchers once VS Code is installed, or to read/edit existing valid symlinks.

---

## 3. Check VS Code `code` CLI on Windows 11

Run this in **PowerShell** on your Windows 11 PC:

```powershell
where.exe code.cmd; where.exe code; code --version
```

If `code.cmd` is not found:
1. Open VS Code.
2. Press `Ctrl+Shift+P`.
3. Run: **Shell Command: Install 'code' command in PATH**.
4. Close and reopen PowerShell / Explorer.

Note: Each `.cmd` launcher also automatically searches the standard Windows VS Code install locations if `code.cmd` is not on `PATH`:
- `%LOCALAPPDATA%\Programs\Microsoft VS Code\bin\code.cmd`
- `%ProgramFiles%\Microsoft VS Code\bin\code.cmd`
- `%ProgramFiles(x86)%\Microsoft VS Code\bin\code.cmd`

---

## 4. Run the Windows 11 Verification Script

Open **PowerShell** in the Smart POS project root and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\00_EXAM_QUICK_ACCESS\verify_windows_shortcuts.ps1
```

What it checks (read-only):
- Developer Mode and Administrator elevation status.
- VS Code `code.cmd` availability.
- All **70 symbolic links**: confirms each exists, has `LinkType = SymbolicLink` (flags ZIP-flattened text stubs or copies), uses a **relative** target, and resolves to the exact original project file or folder.
- All **70 `.cmd` launchers**: confirms `RAW_TARGET=%~dp0...` resolves to the exact original file or folder, the target exists, `where code.cmd` detection is present, and `call "%CODE_BIN%"` is quoted.
- Flags any unexpected non-symlink source files inside `00_EXAM_QUICK_ACCESS/`.

Exit codes:
- `0` — All 70 symlinks, all 70 `.cmd` launchers, and VS Code CLI passed.
- `1` — One or more symlinks or `.cmd` launchers failed.
- `2` — All 70 symlinks and launchers passed, but VS Code CLI was not found.

---

## 5. Repair Flattened Symlinks (Only If Verification Fails)

If extracting a ZIP archive on Windows turned the symlinks into tiny text files (containing only `../../...`), preview first:

```powershell
powershell -ExecutionPolicy Bypass -File .\00_EXAM_QUICK_ACCESS\repair_windows_symlinks.ps1 -DryRun
```

Then (with **Developer Mode ON** or in an **Administrator** PowerShell window), recreate the relative NTFS symlinks:

```powershell
powershell -ExecutionPolicy Bypass -File .\00_EXAM_QUICK_ACCESS\repair_windows_symlinks.ps1
```

Safety guarantees:
- **Never copies source code.** Always creates relative NTFS symbolic links pointing to the original files/folders.
- **Refuses to overwrite** any non-stub file or folder (only replaces missing entries, wrong symlinks, or exact `<512`-byte text stubs matching the expected relative target path).
- Re-run `verify_windows_shortcuts.ps1` afterward to confirm `70 PASS / 0 FAIL`.

---

## 6. How Spaces and Special Characters Are Handled

Every `.cmd` launcher uses:
- `setlocal EnableExtensions` (without delayed expansion, so `!` in folder names is safe).
- Quoted `%~dp0` relative resolution canonicalized with `for %%I in ("%RAW_TARGET%") do set "TARGET=%%~fI"`.
- `goto`-based error labels (avoiding multi-line `if (...)` parenthesis crashes on paths containing `(`, `)`, `&`, or spaces).
- `call "%CODE_BIN%" -r -g "%TARGET%"` for the 68 file shortcuts and `call "%CODE_BIN%" -r "%TARGET%"` for the 2 directory shortcuts (`OPEN_BACKEND_ROUTES_FOLDER` and `VIEW_MIGRATIONS_READONLY`).
- `pause` on any error so the window stays open and shows the exact message instead of closing silently.

---

## 7. Quick Edit-Propagation Test (Perform on Windows 11)

1. Double-click `00_EXAM_QUICK_ACCESS\01_BUTTON_AND_STYLING\EDIT_GLOBAL_STYLES.cmd` (or open `EDIT_GLOBAL_STYLES.css` directly).
2. Confirm the tab path in VS Code points to the **original** `src\index.css` in the project root (not a copy inside `00_EXAM_QUICK_ACCESS`).
3. Add a harmless CSS comment, save, check `src\index.css` reflects it, then remove the comment.
