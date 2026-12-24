#!/bin/bash
# Mac'te çalışır: Windows'ta üretilen dist/Bombom.dmg içeriğini imzalayıp Apple'ın aracıyla standart DMG yapar.
set -euo pipefail
cd "$(dirname "$0")/.."
W=$(mktemp -d); mkdir "$W/m" "$W/d" out
hdiutil attach dist/Bombom.dmg -nobrowse -readonly -mountpoint "$W/m"
ditto "$W/m/Bombom.app" "$W/d/Bombom.app"; cp "$W/m/ILK ACILIS.txt" "$W/d/"; ln -s /Applications "$W/d/Applications"
hdiutil detach "$W/m"
xattr -cr "$W/d/Bombom.app"
codesign --force --deep --sign - "$W/d/Bombom.app"
codesign --verify --deep --strict "$W/d/Bombom.app"
hdiutil create -volname Bombom -srcfolder "$W/d" -fs HFS+ -format UDZO -ov out/Bombom.dmg
hdiutil verify out/Bombom.dmg
