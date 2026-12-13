#!/bin/zsh
# RhineStudy Mac 启动脚本
# 双击运行，或在终端中执行

cd "$(dirname "$0")" || exit 1

# 尝试加载 zsh 配置（双击 .command 时可能不加载）
if [ -f "$HOME/.zshrc" ]; then
    source "$HOME/.zshrc"
fi

# Node 版本是否满足 Vite 7：20.19+ 或 22.12+（这里只卡 20.19 下限）
node_ok() {
    local version major rest minor
    [ -x "$1" ] || return 1
    version="$("$1" --version 2>/dev/null)" || return 1
    version="${version#v}"
    major="${version%%.*}"
    rest="${version#*.}"
    minor="${rest%%.*}"
    [ "$major" -gt 20 ] || { [ "$major" -eq 20 ] && [ "$minor" -ge 19 ]; }
}

# 双击启动时 PATH 可能不完整，而且旧版本 Node 可能排在前面（例如 ~/.local/node/bin）。
# 这里按常见安装位置挑一个满足版本要求的 Node。
if ! node_ok "$(command -v node 2>/dev/null)"; then
    for candidate in /usr/local/bin /opt/homebrew/bin "$HOME/.local/node/bin" "$HOME/.volta/bin" "$HOME/.local/bin"; do
        if node_ok "$candidate/node"; then
            export PATH="$candidate:$PATH"
            break
        fi
    done
fi
# nvm 的路径要先判断目录存在，否则 zsh 的空通配符会直接报错退出。
if ! node_ok "$(command -v node 2>/dev/null)" && [ -d "$HOME/.nvm/versions/node" ]; then
    for candidate in "$HOME"/.nvm/versions/node/*/bin; do
        if node_ok "$candidate/node"; then
            export PATH="$candidate:$PATH"
            break
        fi
    done
fi

red='\033[0;31m'
green='\033[0;32m'
yellow='\033[1;33m'
cyan='\033[0;36m'
nc='\033[0m'

echo ""
echo "${cyan}======================================${nc}"
echo "${cyan}   RhineStudy 莱茵学习终端启动器${nc}"
echo "${cyan}======================================${nc}"
echo ""

if ! command -v node >/dev/null 2>&1; then
    echo "${red}未检测到 Node.js${nc}"
    echo ""
    echo "如果刚刚装过 Node.js，先在终端里执行："
    echo "  export PATH=\"/usr/local/bin:\$PATH\""
    echo "  node -v"
    echo ""
    echo "能显示版本号后，再双击本文件即可。"
    echo ""
    echo "请先安装 Node.js 20.19 或更高版本："
    echo "  https://nodejs.org/"
    echo ""
    echo "也可以使用 Homebrew：brew install node"
    echo ""
    read -r -s -k 1 "?按任意键退出..."
    echo ""
    exit 1
fi

NODE_VERSION="$(node --version)"
NODE_MAJOR="${NODE_VERSION#v}"
NODE_MAJOR="${NODE_MAJOR%%.*}"
NODE_REST="${NODE_VERSION#v*.}"
NODE_MINOR="${NODE_REST%%.*}"

if [ "$NODE_MAJOR" -lt 20 ] || { [ "$NODE_MAJOR" -eq 20 ] && [ "$NODE_MINOR" -lt 19 ]; }; then
    echo "${red}Node.js 版本过低：${NODE_VERSION}${nc}"
    echo ""
    echo "Vite 7 需要 20.19 或更高版本，请到 https://nodejs.org/ 更新后再运行。"
    echo ""
    read -r -s -k 1 "?按任意键退出..."
    echo ""
    exit 1
fi

echo "${green}Node.js ${NODE_VERSION}${nc}"
echo ""

if [ ! -d node_modules ]; then
    echo "${yellow}首次运行，正在安装依赖（需要联网）...${nc}"
    echo ""
    if [ -f package-lock.json ]; then
        npm ci || npm install
    else
        npm install
    fi
    if [ ! -d node_modules ]; then
        echo ""
        echo "${red}依赖安装失败${nc}"
        echo ""
        echo "可以试试："
        echo "  1. 检查网络连接"
        echo "  2. npm config set registry https://registry.npmmirror.com"
        echo "  3. 手动执行：cd \"$(pwd)\" && npm install"
        echo ""
        read -r -s -k 1 "?按任意键退出..."
        echo ""
        exit 1
    fi
    echo ""
    echo "${green}依赖安装完成${nc}"
    echo ""
fi

echo "${yellow}正在检查在线音乐组件...${nc}"
node scripts/setup-music.mjs || true
echo ""

echo "${yellow}启动开发服务器...${nc}"
echo "${cyan}浏览器会自动打开 http://127.0.0.1:5173/${nc}"
echo "${cyan}按 Ctrl+C 停止服务器${nc}"
echo ""

npm run dev -- --open
