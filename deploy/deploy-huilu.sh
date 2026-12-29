#!/usr/bin/env bash
# 一键更新部署：把《回炉》网页版（源码目录或 zip 包）发布到服务器（/huilu/）
# 用法：
#   export STUDY_SERVER="http://你的服务器地址"      # 公网验收用（必填）
#   export SSH_HOST="你的服务器SSH别名"              # ~/.ssh/config 里的 Host，默认 study-server
#   export SSH_CONFIG=""                             # 可选：ssh -F 配置文件路径
#   bash deploy/deploy-huilu.sh [源码目录或 zip 路径]  # 默认用 sites/huilu/
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SSH_HOST="${SSH_HOST:-study-server}"
SSH_CONFIG="${SSH_CONFIG:-}"
SERVER="${STUDY_SERVER:-}"
[ -n "$SERVER" ] || { echo "请先设置 STUDY_SERVER，例如 export STUDY_SERVER=http://你的服务器IP"; exit 1; }
SERVER="${SERVER%/}"
SSH_OPTS=(-o BatchMode=yes)
[ -n "$SSH_CONFIG" ] && SSH_OPTS+=(-F "$SSH_CONFIG")

DEST="/var/www/huilu"
STAGE="/var/www/huilu.staging"
WORK="$ROOT/tmp"
CHECK_PAGE="$WORK/huilu_check_page.html"
mkdir -p "$WORK"

SRC="${1:-$ROOT/sites/huilu}"

# 0. 目录则打 zip；统一用 zip 走后续流程
if [ -d "$SRC" ]; then
  ZIP="$WORK/huilu-deploy.zip"
  python3 - "$SRC" "$ZIP" <<'EOF'
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
if os.path.exists(dst):
    os.remove(dst)
with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk(src):
        for f in sorted(files):
            p = os.path.join(root, f)
            z.write(p, os.path.relpath(p, src).replace(os.sep, "/"))
EOF
  echo "源码目录已打包 -> $ZIP"
else
  ZIP="$SRC"
fi
[ -f "$ZIP" ] || { echo "找不到源码目录或 zip: $SRC"; exit 1; }

# zip 预检 + 取 index.html 哈希
read -r COUNT SIZE_MB LOCAL_INDEX_SHA < <(python3 - "$ZIP" <<'EOF'
import sys, zipfile, hashlib
z = zipfile.ZipFile(sys.argv[1])
names = [i.filename.replace("\\", "/") for i in z.infolist() if not i.filename.endswith("/")]
assert "index.html" in names, "index.html 不在压缩包最外层"
assert "sw.js" in names and "bank.js" in names, "缺少 sw.js / bank.js"
size = sum(i.file_size for i in z.infolist()) / 1048576
byname = {i.filename.replace("\\", "/"): i for i in z.infolist()}
print(len(names), f"{size:.2f}", hashlib.sha256(z.read(byname["index.html"])).hexdigest())
EOF
)
LOCAL_INDEX_SHA="${LOCAL_INDEX_SHA%$'\r'}"
echo "zip 预检通过: ${COUNT} 个文件, 解压 ${SIZE_MB} MB"

# 1. 上传 zip 到服务器临时位置
scp "${SSH_OPTS[@]}" -q "$ZIP" "$SSH_HOST:/tmp/huilu-deploy.zip"

# 2. 远端解压到 staging -> 校验 -> 原子切换
ssh "${SSH_OPTS[@]}" "$SSH_HOST" "
set -e
rm -rf '$STAGE' && mkdir -p '$STAGE'
python3 - <<'PY'
import os, zipfile
z = zipfile.ZipFile('/tmp/huilu-deploy.zip')
dest = '$STAGE'
n = 0
for info in z.infolist():
    name = info.filename.replace('\\\\', '/')
    if name.endswith('/'):
        continue
    target = os.path.join(dest, name)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, 'wb') as f:
        f.write(z.read(info))
    n += 1
print('extracted', n)
PY
[ -f '$STAGE/index.html' ] && [ -f '$STAGE/sw.js' ] && [ -f '$STAGE/bank.js' ] || { echo 'staging 校验失败'; exit 1; }
chown -R www-data:www-data '$STAGE'
chmod -R u+rwX,go+rX '$STAGE'
if [ -d '$DEST' ]; then rm -rf '$DEST.prev'; mv '$DEST' '$DEST.prev'; fi
mv '$STAGE' '$DEST'
rm -f /tmp/huilu-deploy.zip
echo \"远端文件数: \$(find '$DEST' -type f | wc -l)\"
"

# 3. 公网校验：/huilu/ 首页 200 且内容与 zip 内 index.html 完全一致
PAGE_CODE="$(curl -sS -m 300 -o "$CHECK_PAGE" -w '%{http_code}' "$SERVER/huilu/")"
echo "公网 /huilu/ -> HTTP $PAGE_CODE"
[ "$PAGE_CODE" = "200" ] || { echo "公网校验未通过!"; exit 1; }
python3 - "$CHECK_PAGE" "$LOCAL_INDEX_SHA" <<'EOF'
import sys, hashlib
data = open(sys.argv[1], "rb").read()
sha = hashlib.sha256(data).hexdigest()
assert sha == sys.argv[2], f"公网首页与 zip 内 index.html 不一致: {sha[:16]} vs {sys.argv[2][:16]}"
assert "回炉".encode() in data, "首页内容里没有『回炉』"
print("公网首页 sha256 与 zip 内 index.html 完全一致 ✓")
EOF

# 4. 关键资源与响应头（带 Accept-Encoding: gzip 真实验证压缩）
for f in sw.js bank.js app.js manifest.webmanifest vendor/sql-wasm.wasm; do
  printf "  %-24s " "$f"
  curl -sS -m 300 -H "Accept-Encoding: gzip" -o /dev/null -w "HTTP %{http_code}  type=%{content_type}  size=%{size_download}B  enc=%header{content-encoding}\n" "$SERVER/huilu/$f"
done
echo "部署完成 -> $SERVER/huilu/"
