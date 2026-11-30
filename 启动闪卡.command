#!/bin/zsh
# 双击即可启动期末复习闪卡：优先使用已构建产物，缺失时自动构建。
set -e
cd "$(dirname "$0")"

# 双击启动时 PATH 可能不完整，补上 Homebrew 常见路径。
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  echo "未找到 Node.js，请先安装 Node.js 20.19 或更高版本。"
  read -r "?按回车键退出..."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "首次运行，正在安装依赖……"
  npm install
fi

# npm start 会自动构建前后端，然后启动本地服务并唤起应用窗口。
npm start

echo ""
echo "闪卡服务已停止。"
read -r "?按回车键关闭窗口..."
