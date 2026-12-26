#!/usr/bin/env bash
# Đóng gói .deb và .tar.gz từ target/release. Dùng: cargo build --release && packaging/linux.sh
set -euo pipefail
umask 022
cd "$(dirname "$0")/.."
. packaging/version.sh
ARCH=$(dpkg --print-architecture 2>/dev/null || uname -m)
OUT=target/dist; NAME=Meatro-Flow-R-$VERSION-linux-$ARCH
ROOT=$(mktemp -d); trap 'rm -rf "$ROOT"' EXIT
chmod 755 "$ROOT"; mkdir -p "$OUT"

desktop() { cat <<D
[Desktop Entry]
Type=Application
Name=Meatro Flow R
Comment=Screen maps of Android, iOS and web apps
Exec=$1
Icon=${2:-meatro-flow-r}
Categories=Development;
StartupWMClass=meatro-flow-r
Terminal=false
D
}

# .deb: hai file chạy nằm cạnh nhau để app tìm thấy lệnh mflow.
D=$ROOT/deb
install -Dm755 -t "$D/usr/lib/meatro-flow-r" target/release/meatro-flow-r target/release/mflow
mkdir -p "$D/usr/bin" "$D/usr/share/applications" "$D/DEBIAN"
ln -s ../lib/meatro-flow-r/meatro-flow-r "$D/usr/bin/meatro-flow-r"
ln -s ../lib/meatro-flow-r/mflow "$D/usr/bin/mflow"
install -Dm644 packaging/icon.png "$D/usr/share/icons/hicolor/512x512/apps/meatro-flow-r.png"
desktop meatro-flow-r > "$D/usr/share/applications/meatro-flow-r.desktop"
cat > "$D/DEBIAN/control" <<C
Package: meatro-flow-r
Version: $VERSION
Architecture: $ARCH
Maintainer: Meatro Flow <noreply@users.noreply.github.com>
Section: devel
Priority: optional
Installed-Size: $(du -sk "$D/usr" | cut -f1)
Depends: libc6, libgcc-s1, libxcb1, libxkbcommon0, libxkbcommon-x11-0, libfontconfig1, libvulkan1
Recommends: mesa-vulkan-drivers, ffmpeg
Description: Meatro Flow R
 Screen maps, tasks and bug evidence for Android, iOS and web apps, captured with Maestro.
C
dpkg-deb --root-owner-group --build "$D" "$OUT/$NAME.deb" > /dev/null

# .tar.gz: máy không dùng .deb. install.sh chép vào ~/.local, không cần quyền root.
T=$ROOT/meatro-flow-r
install -Dm755 -t "$T" target/release/meatro-flow-r target/release/mflow
install -m644 packaging/icon.png "$T/icon.png"
cat > "$T/install.sh" <<'I'
#!/bin/sh
# Installs for the current user into ~/.local. Uninstall: ./install.sh --remove
set -e
cd "$(dirname "$0")"
L=$HOME/.local; A=$L/share/meatro-flow-r; M=$L/share/applications/meatro-flow-r.desktop
if [ "$1" = --remove ]; then
  rm -f "$A/meatro-flow-r" "$A/mflow" "$A/icon.png" "$M" "$L/bin/meatro-flow-r"
  rmdir "$A" 2>/dev/null || true
  echo "Removed. Project data (~/.meatro-flow) was not touched."; exit
fi
mkdir -p "$A" "$L/bin" "$L/share/applications"
# Write the new file, then rename: an open app keeps running, the next start uses the new version.
for f in meatro-flow-r mflow icon.png; do cp "$f" "$A/$f.new"; mv -f "$A/$f.new" "$A/$f"; done
ln -sf "$A/meatro-flow-r" "$L/bin/meatro-flow-r"
cat > "$M" <<D
DESKTOP
D
echo "Installed. Open \"Meatro Flow R\" from the applications menu."
echo "mflow command: $A/mflow"
I
python3 - "$T/install.sh" "$(desktop '"$A/meatro-flow-r"' '$A/icon.png')" <<'P'
import sys
f, d = sys.argv[1:]
s = open(f).read(); open(f, 'w').write(s.replace('DESKTOP', d.rstrip()))
P
chmod 755 "$T/install.sh"
tar -C "$ROOT" --owner=0 --group=0 -czf "$OUT/$NAME.tar.gz" meatro-flow-r
ls -lh "$OUT"
