@echo off
setlocal EnableExtensions
set "RAW_TARGET=%~dp0..\..\server\routes\adminMigrationBackup.ts"
for %%I in ("%RAW_TARGET%") do set "TARGET=%%~fI"
if not exist "%TARGET%" goto :missing_target

set "CODE_BIN="
for /f "delims=" %%C in ('where code.cmd 2^>nul') do if not defined CODE_BIN set "CODE_BIN=%%~fC"
if not defined CODE_BIN if exist "%LOCALAPPDATA%\Programs\Microsoft VS Code\bin\code.cmd" set "CODE_BIN=%LOCALAPPDATA%\Programs\Microsoft VS Code\bin\code.cmd"
if not defined CODE_BIN if exist "%ProgramFiles%\Microsoft VS Code\bin\code.cmd" set "CODE_BIN=%ProgramFiles%\Microsoft VS Code\bin\code.cmd"
if not defined CODE_BIN if exist "%ProgramFiles(x86)%\Microsoft VS Code\bin\code.cmd" set "CODE_BIN=%ProgramFiles(x86)%\Microsoft VS Code\bin\code.cmd"
if not defined CODE_BIN for /f "delims=" %%C in ('where code.exe 2^>nul') do if not defined CODE_BIN set "CODE_BIN=%%~fC"
if not defined CODE_BIN goto :no_code

call "%CODE_BIN%" -r -g "%TARGET%"
if errorlevel 1 goto :open_failed
endlocal
exit /b 0

:missing_target
echo [ERROR] Original target not found:
echo   "%TARGET%"
echo Keep 00_EXAM_QUICK_ACCESS inside the Smart POS project root.
pause
endlocal
exit /b 1

:no_code
echo [ERROR] VS Code command-line launcher (code.cmd) was not found.
echo Open VS Code, press Ctrl+Shift+P, and run: Shell Command: Install code command in PATH
echo Target: "%TARGET%"
pause
endlocal
exit /b 1

:open_failed
echo [ERROR] Failed to open "%TARGET%" in VS Code.
pause
endlocal
exit /b 1
