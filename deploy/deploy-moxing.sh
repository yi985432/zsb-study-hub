#!/usr/bin/env bash
# 一键更新部署：把《机械工程基础 · 交互模型》（源码目录或 zip 包）发布到服务器（/moxing/）
# 用法：
#   export STUDY_SERVER="http://你的服务器地址"      # 公网验收用（必填）
#   export SSH_HOST="你的服务器SSH别名"              # ~/.ssh/config 里的 Host，默认 study-server
#   export SSH_CONFIG=""                             # 可选：ssh -F 配置文件路径
#   bash deploy/deploy-moxing.sh [源码目录或 zip 路径]  # 默认用 sites/moxing/
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SSH_HOST="${SSH_HOST:-study-server}"
SSH_CONFIG="${SSH_CONFIG:-}"
SERVER="${STUDY_SERVER:-}"
[ -n "$SERVER" ] || { echo "请先设置 STUDY_SERVER，例如 export STUDY_SERVER=http://你的服务器IP"; exit 1; }
SERVER="${SERVER%/}"
SSH_OPTS=(-o BatchMode=yes)
[ -n "$SSH_CONFIG" ] && SSH_OPTS+=(-F "$SSH_CONFIG")

DEST="/var/www/moxing"
STAGE="/var/www/moxing.staging"
WORK="$ROOT/tmp"
mkdir -p "$WORK"

SRC="${1:-$ROOT/sites/moxing}"

# 0. 目录则打成「带唯一顶层目录 moxing/」的 zip；传 zip 则原样使用
if [ -d "$SRC" ]; then
  ZIP="$WORK/moxing-deploy-src.zip"
  python3 - "$SRC" "$ZIP" <<'EOF'
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
if os.path.exists(dst):
    os.remove(dst)
with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk(src):
        for f in sorted(files):
            p = os.path.join(root, f)
            rel = os.path.relpath(p, src).replace(os.sep, "/")
            z.write(p, "moxing/" + rel)
EOF
  echo "源码目录已打包 -> $ZIP"
else
  ZIP="$SRC"
fi
[ -f "$ZIP" ] || { echo "找不到源码目录或 zip: $SRC"; exit 1; }

# 预检：zip 内应有唯一顶层目录，index.html 在其下
python3 - "$ZIP" <<'EOF'
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
names = [i.filename.replace("\\", "/") for i in z.infolist() if not i.filename.endswith("/")]
tops = {n.split("/")[0] for n in names if "/" in n}
assert len(tops) == 1 and all("/" in n for n in names), f"zip 顶层应只有一个目录: {tops}"
top = next(iter(tops))
assert f"{top}/index.html" in names, "缺少 index.html"
assert f"{top}/js/app.js" in names and f"{top}/assets/app.css" in names, "缺少 app.js / app.css"
size = sum(i.file_size for i in z.infolist()) / 1048576
print(f"zip 预检通过: {len(names)} 个文件, 顶层目录 {top}, 解压 {size:.2f} MB")
EOF

# 1. 上传 zip 到服务器临时位置
scp "${SSH_OPTS[@]}" -q "$ZIP" "$SSH_HOST:/tmp/moxing-deploy.zip"

# 2. 远端：剥掉顶层目录解压到 staging -> 校验 -> 原子切换
ssh "${SSH_OPTS[@]}" "$SSH_HOST" "
set -e
rm -rf '$STAGE' && mkdir -p '$STAGE'
python3 - <<'PY'
import os, zipfile
z = zipfile.ZipFile('/tmp/moxing-deploy.zip')
dest = '$STAGE'
top = None
n = 0
for info in z.infolist():
    name = info.filename.replace('\\\\', '/')
    if name.endswith('/'):
        continue
    if top is None:
        top = name.split('/', 1)[0]
    rel = name.split('/', 1)[1] if '/' in name else ''
    if not rel:
        continue
    target = os.path.join(dest, rel)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, 'wb') as f:
        f.write(z.read(info))
    n += 1
print('extracted', n)
PY
[ -f '$STAGE/index.html' ] && [ -f '$STAGE/js/app.js' ] || { echo 'staging 校验失败'; exit 1; }
chown -R www-data:www-data '$STAGE'
chmod -R u+rwX,go+rX '$STAGE'
if [ -d '$DEST' ]; then rm -rf '$DEST.prev'; mv '$DEST' '$DEST.prev'; fi
mv '$STAGE' '$DEST'
rm -f /tmp/moxing-deploy.zip
echo \"远端文件数: \$(find '$DEST' -type f | wc -l)\"
"

# 3. 公网逐文件校验：全部文件 200 且 SHA256 与 zip 内一致
python3 - "$ZIP" "$SERVER" <<'EOF'
import sys, time, zipfile, hashlib, urllib.request
z = zipfile.ZipFile(sys.argv[1]); base = sys.argv[2] + "/moxing/"
byname = {i.filename.replace("\\", "/"): i for i in z.infolist()}
names = [n for n in byname if not n.endswith("/")]
bad = []
for n in names:
    rel = n.split("/", 1)[1] if "/" in n else n
    last = None
    for attempt in range(4):
        try:
            r = urllib.request.urlopen(base + rel, timeout=60).read()
            if hashlib.sha256(r).hexdigest() == hashlib.sha256(z.read(byname[n])).hexdigest():
                last = None
                break
            last = "hash mismatch"
        except Exception as e:
            last = str(e)[:50]
        time.sleep(1.5)
    if last:
        bad.append((rel, last))
print(f"公网校验 {len(names)} 个文件: {'全部 200 且哈希一致 ✓' if not bad else bad[:5]}")
if bad:
    sys.exit(1)
EOF
echo "部署完成 -> $SERVER/moxing/"
