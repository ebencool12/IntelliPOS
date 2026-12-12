@echo off
REM ==============================================================================
REM IntelliPOS - Windows Startup Script
REM ==============================================================================

echo ======================================================
echo          Starting IntelliPOS Services...
echo ======================================================

REM Check Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo Error: Node.js is not installed or not found in PATH.
    pause
    exit /b 1
)

REM Install backend dependencies if missing
if not exist "backend\node_modules\" (
    echo Installing backend dependencies...
    cd backend && npm install && cd ..
)

REM Install frontend dependencies if missing
if not exist "frontend\node_modules\" (
    echo Installing frontend dependencies...
    cd frontend && npm install && cd ..
)

REM Check database
if not exist "backend\data\intellipos.db" (
    echo Seeding database...
    cd backend && npm run seed && cd ..
)

echo Launching Backend API (Port 5050)...
start "IntelliPOS Backend" cmd /k "cd backend && npm run dev"

echo Launching Frontend UI (Port 5173)...
start "IntelliPOS Frontend" cmd /k "cd frontend && npm run dev"

echo ======================================================
echo IntelliPOS is starting!
echo Frontend: http://localhost:5173
echo Backend:  http://localhost:5050
echo ======================================================
