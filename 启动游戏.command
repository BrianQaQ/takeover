#!/bin/zsh
cd "$(dirname "$0")"
echo "正在启动《城邦争霸 · 现代沙盒重制版》..."
(sleep 1.2 && open "http://127.0.0.1:4387/") &
node ./server.cjs
