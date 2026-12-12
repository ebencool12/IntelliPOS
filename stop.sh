#!/usr/bin/env bash

# ==============================================================================
# IntelliPOS - Stop Script
# ==============================================================================

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_ROOT"

# Ensure environment paths are included (Homebrew, nvm, fnm, standard bins)
export PATH="/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/local/sbin:$HOME/.local/bin:$PATH"
if [ -d "$HOME/.nvm" ]; then
    export NVM_DIR="$HOME/.nvm"
    [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
fi
if [ -d "$HOME/.fnm" ]; then
    export PATH="$HOME/.fnm/current/bin:$PATH"
fi
if [ -d "$HOME/.volta" ]; then
    export PATH="$HOME/.volta/bin:$PATH"
fi

# Terminal Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BOLD='\033[1m'
NC='\033[0m' # No Color

PID_DIR="$PROJECT_ROOT/.pids"
BACKEND_PID_FILE="$PID_DIR/backend.pid"
FRONTEND_PID_FILE="$PID_DIR/frontend.pid"

BACKEND_PORT=5050
FRONTEND_PORT=5173

echo -e "${YELLOW}${BOLD}▶ Stopping IntelliPOS Services...${NC}\n"

# Function to kill a process by PID file
stop_process_by_file() {
    local name=$1
    local pid_file=$2
    if [ -f "$pid_file" ]; then
        local pid=$(cat "$pid_file")
        if [ -n "$pid" ] && kill -0 "$pid" >/dev/null 2>&1; then
            echo -e "  Stopping $name (PID: $pid)..."
            kill "$pid" >/dev/null 2>&1
            # Give it a moment to terminate gracefully
            sleep 0.5
            if kill -0 "$pid" >/dev/null 2>&1; then
                kill -9 "$pid" >/dev/null 2>&1
            fi
            echo -e "  ${GREEN}✓ $name stopped.${NC}"
        else
            echo -e "  ${YELLOW}ℹ $name PID ($pid) not currently active.${NC}"
        fi
        rm -f "$pid_file"
    fi
}

# Function to kill any lingering processes on given port
stop_process_by_port() {
    local name=$1
    local port=$2
    if command -v lsof >/dev/null 2>&1; then
        local port_pids=$(lsof -ti :$port 2>/dev/null)
        if [ -n "$port_pids" ]; then
            echo -e "  Cleaning up process on port $port ($name)..."
            for p in $port_pids; do
                kill "$p" >/dev/null 2>&1 || true
                sleep 0.2
                kill -9 "$p" >/dev/null 2>&1 || true
            done
            echo -e "  ${GREEN}✓ Freed port $port.${NC}"
        fi
    fi
}

# Stop via PID files first
stop_process_by_file "Backend API" "$BACKEND_PID_FILE"
stop_process_by_file "Frontend UI" "$FRONTEND_PID_FILE"

# Clean up any lingering processes on ports
stop_process_by_port "Backend (Port $BACKEND_PORT)" "$BACKEND_PORT"
stop_process_by_port "Frontend (Port $FRONTEND_PORT)" "$FRONTEND_PORT"

# Clean up pid directory
rm -rf "$PID_DIR"

echo ""
echo -e "${GREEN}${BOLD}======================================================${NC}"
echo -e "${GREEN}${BOLD}       All IntelliPOS services have been stopped.     ${NC}"
echo -e "${GREEN}${BOLD}======================================================${NC}"
