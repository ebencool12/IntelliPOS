@echo off
REM ==============================================================================
REM IntelliPOS - Windows Stop Script
REM ==============================================================================

echo Stopping IntelliPOS services on ports 5050 and 5173...

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5050" ^| findstr "LISTENING"') do (
    echo Terminating backend process (PID: %%a)...
    taskkill /F /PID %%a >nul 2>&1
)

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5173" ^| findstr "LISTENING"') do (
    echo Terminating frontend process (PID: %%a)...
    taskkill /F /PID %%a >nul 2>&1
)

echo IntelliPOS services stopped.
