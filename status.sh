#!/usr/bin/env bash

# ==============================================================================
# IntelliPOS - Status Check Script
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

BACKEND_PORT=5050
FRONTEND_PORT=5173

PID_DIR="$PROJECT_ROOT/.pids"
BACKEND_PID_FILE="$PID_DIR/backend.pid"
FRONTEND_PID_FILE="$PID_DIR/frontend.pid"

echo -e "${BLUE}${BOLD}IntelliPOS Service Status:${NC}\n"

# Backend Status
if command -v curl >/dev/null 2>&1 && curl -s -f "http://localhost:${BACKEND_PORT}/api/v1/health" >/dev/null 2>&1; then
    BACKEND_STATUS="${GREEN}ONLINE (Port ${BACKEND_PORT})${NC}"
elif [ -f "$BACKEND_PID_FILE" ] && kill -0 "$(cat "$BACKEND_PID_FILE")" >/dev/null 2>&1; then
    BACKEND_STATUS="${YELLOW}RUNNING (Starting up / Port ${BACKEND_PORT})${NC}"
else
    BACKEND_STATUS="${RED}STOPPED${NC}"
fi

# Frontend Status
if command -v curl >/dev/null 2>&1 && curl -s -f "http://localhost:${FRONTEND_PORT}" >/dev/null 2>&1; then
    FRONTEND_STATUS="${GREEN}ONLINE (Port ${FRONTEND_PORT})${NC}"
elif [ -f "$FRONTEND_PID_FILE" ] && kill -0 "$(cat "$FRONTEND_PID_FILE")" >/dev/null 2>&1; then
    FRONTEND_STATUS="${YELLOW}RUNNING (Starting up / Port ${FRONTEND_PORT})${NC}"
else
    FRONTEND_STATUS="${RED}STOPPED${NC}"
fi

echo -e "  • Backend API : $BACKEND_STATUS"
echo -e "  • Frontend UI : $FRONTEND_STATUS"
echo ""

if [ -f "$BACKEND_PID_FILE" ]; then
    echo -e "  Backend PID  : $(cat "$BACKEND_PID_FILE")"
fi
if [ -f "$FRONTEND_PID_FILE" ]; then
    echo -e "  Frontend PID : $(cat "$FRONTEND_PID_FILE")"
fi

echo ""
echo -e "  Use ${YELLOW}./start.sh${NC} to start, ${RED}./stop.sh${NC} to stop."
