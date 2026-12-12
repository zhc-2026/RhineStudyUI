#!/bin/zsh
# RhineLabUI Mac 启动脚本
# 双击运行，或在终端中执行

cd "$(dirname "$0")"

# 尝试加载 zsh 配置（双击 .command 时可能不加载）
if [ -f "$HOME/.zshrc" ]; then
    source "$HOME/.zshrc"
fi

# 备用 Node.js 路径
if [ -d "$HOME/.local/node/bin" ]; then
    export PATH="$HOME/.local/node/bin:$PATH"
fi

# 颜色输出
red='\033[0;31m'
green='\033[0;32m'
yellow='\033[1;33m'
cyan='\033[0;36m'
nc='\033[0m'

echo ""
echo "${cyan}╔══════════════════════════════════════╗${nc}"
echo "${cyan}║   RhineStudy .  莱茵-study终端启动器    ║${nc}"
echo "${cyan}╚══════════════════════════════════════╝${nc}"
echo ""

# 检查 Node.js
if ! command -v node &> /dev/null; then
    echo "${red}✗ 未检测到 Node.js${nc}"
    echo ""
    echo "请先安装 Node.js，推荐方式："
    echo ""
    echo "  方式一：官网下载"
    echo "  访问 https://nodejs.org/ 下载 LTS 版本安装"
    echo ""
    echo "  方式二：Homebrew 安装"
    echo "  brew install node"
    echo ""
    read -s -k "?按回车键退出..."
    echo ""
    exit 1
fi

echo "${green}✓ Node.js 版本: $(node --version)${nc}"
echo "${green}✓ npm 版本: $(npm --version)${nc}"
echo ""

# 安装依赖
if [ ! -d node_modules ]; then
    echo "${yellow}→ 首次运行，正在安装依赖...${nc}"
    echo ""

    # 先尝试正常安装
    if ! npm install; then
        echo ""
        echo "${yellow}→ 常规安装失败，尝试关闭 SSL 检查...${nc}"
        echo ""
        npm install --strict-ssl=false
    fi

    if [ ! -d node_modules ]; then
        echo ""
        echo "${red}✗ 依赖安装失败${nc}"
        echo ""
        echo "请尝试以下方法："
        echo "  1. 检查网络连接"
        echo "  2. 切换 npm 镜像源：npm config set registry https://registry.npmmirror.com"
        echo "  3. 手动执行：cd $(pwd) && npm install"
        echo ""
        read -s -k "?按回车键退出..."
        echo ""
        exit 1
    fi

    echo ""
    echo "${green}✓ 依赖安装完成${nc}"
    echo ""
fi

# 启动开发服务器
echo "${yellow}→ 启动开发服务器...${nc}"
echo "${cyan}  浏览器将自动打开 http://127.0.0.1:5173/${nc}"
echo "${cyan}  按 Ctrl+C 停止服务器${nc}"
echo ""

npm run dev -- --open
