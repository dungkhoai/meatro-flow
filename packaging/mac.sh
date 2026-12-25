#!/usr/bin/env bash
# Đóng gói .dmg từ target/release. Dùng: cargo build --release && packaging/mac.sh
set -euo pipefail
cd "$(dirname "$0")/.."
. packaging/version.sh
OUT=target/dist; ROOT=$(mktemp -d); trap 'rm -rf "$ROOT"' EXIT
A="$ROOT/dmg/Meatro Flow R.app/Contents"
mkdir -p "$OUT" "$A/MacOS" "$A/Resources" "$ROOT/icon.iconset"
install -m755 target/release/meatro-flow-r target/release/mflow "$A/MacOS/"
for s in 16 32 128 256; do
  sips -z $s $s packaging/icon.png --out "$ROOT/icon.iconset/icon_${s}x$s.png" > /dev/null
  sips -z $((s * 2)) $((s * 2)) packaging/icon.png --out "$ROOT/icon.iconset/icon_${s}x$s@2x.png" > /dev/null
done
iconutil -c icns "$ROOT/icon.iconset" -o "$A/Resources/icon.icns"
cat > "$A/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Meatro Flow R</string>
  <key>CFBundleDisplayName</key><string>Meatro Flow R</string>
  <key>CFBundleIdentifier</key><string>dev.meatroflow.app-r</string>
  <key>CFBundleExecutable</key><string>meatro-flow-r</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
P
# Chữ ký tạm (ad-hoc): máy Apple Silicon không chạy file không có chữ ký.
codesign --force --sign - "$A/MacOS/mflow"
codesign --force --sign - "$ROOT/dmg/Meatro Flow R.app"
codesign --verify --deep --strict "$ROOT/dmg/Meatro Flow R.app"
ln -s /Applications "$ROOT/dmg/Applications"
hdiutil create -quiet -ov -volname "Meatro Flow R" -srcfolder "$ROOT/dmg" -format UDZO "$OUT/Meatro-Flow-R-$VERSION-mac-$(uname -m).dmg"
ls -lh "$OUT"
