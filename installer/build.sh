#!/usr/bin/env bash
# ساخت نصب‌کنندهٔ NiHUB با NSIS.
#   bash installer/build.sh [version]
# خروجی: installer/out/NiHUB-Setup-<version>.exe
set -euo pipefail
# در git-bash آرگومان‌های /D... به مسیر تبدیل نشوند
export MSYS2_ARG_CONV_EXCL="*"

VER="${1:-1.0.0}"
ROOT="Z:/hermes/projects/NiHUB"
INST="$ROOT/installer"
STAGE="$INST/stage"
OUT="$INST/out"
NSIS="/c/Program Files (x86)/NSIS/makensis.exe"

echo "== ۱/۴ بیلد ریلیز"
cd "$ROOT"
CARGO_HTTP_PROXY="" cargo build --release 2>&1 | tail -2

echo "== ۲/۴ آماده‌سازی stage"
rm -rf "$STAGE" "$OUT"
mkdir -p "$STAGE" "$OUT"
cp "$ROOT/target/release/gadget_hub.exe" "$STAGE/"
cp "$ROOT/LICENSE" "$ROOT/README.md" "$STAGE/"
cp "$ROOT/assets/hub.ico" "$STAGE/"
cp -r "$ROOT/gadgets" "$STAGE/gadgets"
# پیش‌فرض‌های شخصی داخل پکیج نرود
rm -f "$STAGE/gadgets/defaults.json.bak" 2>/dev/null || true

echo "== ۳/۴ نوشتن اسکریپت با BOM (فارسی درست خوانده شود)"
python - "$INST/NiHUB.nsi" "$INST/NiHUB.utf8.nsi" "$VER" <<'PY'
import sys
src, dst, ver = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(src, encoding="utf-8").read()
s = s.replace('VIProductVersion "1.1.0.0"', f'VIProductVersion "{ver}.0"')
open(dst, "w", encoding="utf-8-sig", newline="\n").write(s)
print("wrote", dst, len(s), "chars")
PY

echo "== ۳٫۵/۴ نسخهٔ پرتابل"
cp "$ROOT/target/release/gadget_hub.exe" "$OUT/NiHUB-Portable-$VER.exe"

echo "== ۴/۴ کامپایل با NSIS"
"$NSIS" -V2 "/DVERSION=$VER" "/DSTAGE=$STAGE" "/DOUTDIR=$OUT" "$INST/NiHUB.utf8.nsi" | tail -5

ls -la "$OUT"
python - "$OUT/NiHUB-Setup-$VER.exe" <<'PY'
import hashlib, sys, os
p = sys.argv[1]
print("out :", p, os.path.getsize(p)//1024, "KB")
print("sha256:", hashlib.sha256(open(p,'rb').read()).hexdigest())
PY
