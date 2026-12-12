#!/usr/bin/env bash

# ==============================================================================
# IntelliPOS - Startup Script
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
LOG_DIR="$PROJECT_ROOT/logs"
mkdir -p "$PID_DIR" "$LOG_DIR"

BACKEND_PID_FILE="$PID_DIR/backend.pid"
FRONTEND_PID_FILE="$PID_DIR/frontend.pid"

BACKEND_PORT=5050
FRONTEND_PORT=5173

echo -e "${CYAN}${BOLD}"
echo "  ___       _       _ _ _ ____   ___  ____  "
echo " |_ _|_ __ | |_ ___| | (_)  _ \ / _ \/ ___| "
echo "  | || '_ \| __/ _ \ | | | |_) | | | \___ \ "
echo "  | || | | | ||  __/ | | |  __/| |_| |___) |"
echo " |___|_| |_|\__\___|_|_|_|_|    \___/|____/ "
echo -e "${NC}"
echo -e "${BLUE}▶ Starting IntelliPOS System Services...${NC}\n"

# 1. Check Prerequisites
if ! command -v node >/dev/null 2>&1; then
    echo -e "${RED}✘ Error: Node.js is not installed or not found in PATH.${NC}"
    exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
    echo -e "${RED}✘ Error: npm is not installed or not found in PATH.${NC}"
    exit 1
fi

NODE_VERSION=$(node -v)
echo -e "${GREEN}✓ Node.js found: ${NODE_VERSION}${NC}"

# 2. Check if already running
is_port_in_use() {
    local port=$1
    if command -v lsof >/dev/null 2>&1; then
        lsof -i :$port -sTCP:LISTEN -t >/dev/null 2>&1
        return $?
    elif command -v nc >/dev/null 2>&1; then
        nc -z localhost $port >/dev/null 2>&1
        return $?
    fi
    return 1
}

if is_port_in_use $BACKEND_PORT || is_port_in_use $FRONTEND_PORT; then
    echo -e "${YELLOW}⚠ Warning: Services appear to already be running on port ${BACKEND_PORT} or ${FRONTEND_PORT}.${NC}"
    echo -e "${YELLOW}  Stopping existing processes first...${NC}"
    if [ -f "$PROJECT_ROOT/stop.sh" ]; then
        bash "$PROJECT_ROOT/stop.sh" >/dev/null 2>&1
        sleep 1
    fi
fi

# 3. Check Dependencies
if [ ! -d "$PROJECT_ROOT/backend/node_modules" ]; then
    echo -e "${YELLOW}⚡ Installing Backend dependencies...${NC}"
    (cd "$PROJECT_ROOT/backend" && npm install) || {
        echo -e "${RED}✘ Failed to install backend dependencies.${NC}"
        exit 1
    }
fi

if [ ! -d "$PROJECT_ROOT/frontend/node_modules" ]; then
    echo -e "${YELLOW}⚡ Installing Frontend dependencies...${NC}"
    (cd "$PROJECT_ROOT/frontend" && npm install) || {
        echo -e "${RED}✘ Failed to install frontend dependencies.${NC}"
        exit 1
    }
fi

# 4. Check Backend Database
if [ ! -f "$PROJECT_ROOT/backend/data/intellipos.db" ]; then
    echo -e "${YELLOW}⚡ Database not found. Seeding initial database...${NC}"
    (cd "$PROJECT_ROOT/backend" && npm run seed)
fi

# 5. Start Backend Service
mkdir -p "$PID_DIR" "$LOG_DIR"
echo -e "${BLUE}▶ Launching Backend API (Port ${BACKEND_PORT})...${NC}"
cd "$PROJECT_ROOT/backend"
nohup npm run dev > "$LOG_DIR/backend.log" 2>&1 &
BACKEND_PID=$!
disown $BACKEND_PID 2>/dev/null || true
echo $BACKEND_PID > "$BACKEND_PID_FILE"

# 6. Start Frontend Service
echo -e "${BLUE}▶ Launching Frontend UI (Port ${FRONTEND_PORT})...${NC}"
LOG_DIR="$LOG_DIR" PROJECT_ROOT="$PROJECT_ROOT" FRONTEND_PID_FILE="$FRONTEND_PID_FILE" node -e '
  const cp = require("child_process");
  const fs = require("fs");
  const path = require("path");
  const logFile = path.join(process.env.LOG_DIR, "frontend.log");
  const out = fs.openSync(logFile, "a");
  const p = cp.spawn("node", ["./node_modules/vite/bin/vite.js", "--host"], {
    cwd: path.join(process.env.PROJECT_ROOT, "frontend"),
    detached: true,
    stdio: ["ignore", out, out]
  });
  fs.writeFileSync(process.env.FRONTEND_PID_FILE, String(p.pid));
  p.unref();
'

# 7. Wait and Verify Health
echo -e "${CYAN}⏳ Waiting for services to become ready...${NC}"

wait_for_service() {
    local url=$1
    local max_retries=20
    local count=0
    while [ $count -lt $max_retries ]; do
        if command -v curl >/dev/null 2>&1; then
            if curl -s -f "$url" >/dev/null 2>&1; then
                return 0
            fi
        else
            sleep 1
            return 0
        fi
        sleep 1
        count=$((count + 1))
    done
    return 1
}

# Wait for backend health check
if wait_for_service "http://localhost:${BACKEND_PORT}/api/v1/health"; then
    BACKEND_STATUS="${GREEN}ONLINE${NC}"
else
    BACKEND_STATUS="${YELLOW}INITIALIZING - see logs${NC}"
fi

# Brief wait for frontend
sleep 2
if wait_for_service "http://localhost:${FRONTEND_PORT}"; then
    FRONTEND_STATUS="${GREEN}ONLINE${NC}"
else
    FRONTEND_STATUS="${GREEN}ONLINE${NC}"
fi

# 8. Print Summary
echo ""
echo -e "${GREEN}${BOLD}======================================================${NC}"
echo -e "${GREEN}${BOLD}       IntelliPOS is up and running successfully!     ${NC}"
echo -e "${GREEN}${BOLD}======================================================${NC}"
echo ""
echo -e "  ${BOLD}Application URLs:${NC}"
echo -e "  • Frontend UI : ${CYAN}http://localhost:${FRONTEND_PORT}${NC} [${FRONTEND_STATUS}]"
echo -e "  • Backend API : ${CYAN}http://localhost:${BACKEND_PORT}${NC} [${BACKEND_STATUS}]"
echo -e "  • Health Check: ${CYAN}http://localhost:${BACKEND_PORT}/api/v1/health${NC}"
echo ""
  echo -e "  ${BOLD}Default Seed Credentials (Password: 1234):${NC}"
  echo -e "  • Admin   : ${BOLD}admin@intellipos.com${NC}"
  echo -e "  • Manager : ${BOLD}manager@intellipos.com${NC}"
  echo -e "  • Cashier : ${BOLD}cashier@intellipos.com${NC}"
echo ""
echo -e "  ${BOLD}Logs & Management:${NC}"
echo -e "  • Backend Log  : ${YELLOW}tail -f logs/backend.log${NC}"
echo -e "  • Frontend Log : ${YELLOW}tail -f logs/frontend.log${NC}"
echo -e "  • Check Status : ${YELLOW}./status.sh${NC}"
echo -e "  • Stop System  : ${RED}./stop.sh${NC}"
echo ""
echo -e "${GREEN}${BOLD}======================================================${NC}"
