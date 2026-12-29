#!/usr/bin/env bash
# 一键更新部署：把《毛概与习概 · 知识脉络》单页推到服务器（/zhengzhi/）
# 用法：
#   export STUDY_SERVER="http://你的服务器地址"      # 公网验收用（必填）
#   export SSH_HOST="你的服务器SSH别名"              # ~/.ssh/config 里的 Host，默认 study-server
#   export SSH_CONFIG=""                             # 可选：ssh -F 配置文件路径
#   bash deploy/deploy-zhengzhi.sh [源 html 路径]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SSH_HOST="${SSH_HOST:-study-server}"
SSH_CONFIG="${SSH_CONFIG:-}"
SERVER="${STUDY_SERVER:-}"
[ -n "$SERVER" ] || { echo "请先设置 STUDY_SERVER，例如 export STUDY_SERVER=http://你的服务器IP"; exit 1; }
SERVER="${SERVER%/}"
SSH_OPTS=(-o BatchMode=yes)
[ -n "$SSH_CONFIG" ] && SSH_OPTS+=(-F "$SSH_CONFIG")

SRC="${1:-$ROOT/sites/zhengzhi/index.html}"
REMOTE_DIR="/var/www/zhengzhi"
REMOTE_FILE="$REMOTE_DIR/index.html"
PUBLIC_URL="$SERVER/zhengzhi/"
CHECK_PAGE="$ROOT/tmp/zhengzhi_check.html"
mkdir -p "$ROOT/tmp"

[ -f "$SRC" ] || { echo "源文件不存在: $SRC"; exit 1; }

LOCAL_SHA="$(sha256sum "$SRC" | cut -d' ' -f1)"
echo "源文件 : $SRC ($(stat -c%s "$SRC") bytes)"
echo "sha256 : $LOCAL_SHA"

# 1. 上传到临时文件（不覆盖线上，避免半截文件对外）
scp "${SSH_OPTS[@]}" -q "$SRC" "$SSH_HOST:$REMOTE_DIR/.index.html.tmp"

# 2. 远端校验哈希 -> 原子替换 -> 本机回环自测
ssh "${SSH_OPTS[@]}" "$SSH_HOST" "
  set -e
  REMOTE_SHA=\$(sha256sum $REMOTE_DIR/.index.html.tmp | cut -d' ' -f1)
  [ \"\$REMOTE_SHA\" = \"$LOCAL_SHA\" ] || { echo '哈希不一致，已中止'; rm -f $REMOTE_DIR/.index.html.tmp; exit 1; }
  mv -f $REMOTE_DIR/.index.html.tmp $REMOTE_FILE
  chown www-data:www-data $REMOTE_FILE
  chmod 644 $REMOTE_FILE
  code=\$(curl -sS -m 5 -o /dev/null -w '%{http_code}' http://127.0.0.1/zhengzhi/)
  echo \"服务器自测: HTTP \$code\"
"

# 3. 从本机走公网验证
CODE="$(curl -sS -m 300 -o "$CHECK_PAGE" -w '%{http_code}' "$PUBLIC_URL")"
PUB_SHA="$(sha256sum "$CHECK_PAGE" | cut -d' ' -f1 | tr -d '\r')"
echo "公网验证: HTTP $CODE  sha256=$PUB_SHA"
[ "$CODE" = "200" ] && [ "$PUB_SHA" = "$LOCAL_SHA" ] || { echo "公网校验未通过!"; exit 1; }
echo "部署完成 -> $PUBLIC_URL"
