#!/bin/bash
# GitHub'ın Mac'inde: DMG'yi kurar, açar, sonra aynı uygulamayla uçtan uca testi çalıştırır.
set -uo pipefail
cd "$(dirname "$0")/.."
OUT="$PWD/test-out"; mkdir -p "$OUT"; fail=0
sw_vers; uname -m
if [ "$(uname -m)" = arm64 ] && ! arch -x86_64 /usr/bin/true 2>/dev/null; then
  softwareupdate --install-rosetta --agree-to-license
fi
hdiutil imageinfo dist/Bombom.dmg | grep -E "Format|Class" 
# Çift tıklamadaki gibi: seçenek vermeden bağla.
open -W dist/Bombom.dmg; sleep 4
V=$(ls -d /Volumes/BOMBOM /Volumes/Bombom 2>/dev/null | head -1); mount | grep -i bombom; ls -la "$V" || { echo "HATA: DMG açılmadı"; exit 1; }
rm -rf /Applications/Bombom.app; ditto "$V/Bombom.app" /Applications/Bombom.app || exit 1
screencapture -x "$OUT/dmg.png"
hdiutil detach "$V"
plutil -lint /Applications/Bombom.app/Contents/Info.plist

echo "== Uygulamayı aç"
open /Applications/Bombom.app
# M serisinde ilk açılışta Rosetta çevirisi sürer; pencerenin çizilmesini bekle.
t=0; until pgrep -f "Bombom.app.*Helper \(Renderer\)" >/dev/null || [ $t -ge 90 ]; do sleep 1; t=$((t+1)); done
echo "pencere süreci: ${t} sn"; [ $t -lt 90 ] || fail=1
sleep 6
if pgrep -fl "Bombom.app/Contents/MacOS/Electron"; then echo "OK   uygulama açık kaldı"; else echo "HATA uygulama kapandı"; fail=1; fi
pgrep -fl "Bombom.app.*Helper" | cut -c1-120
screencapture -x "$OUT/uygulama.png"
pkill -f "Bombom.app/Contents/MacOS/Electron"; sleep 2

echo "== Uçtan uca test"
T=$(mktemp -d)/Bombom.app; ditto /Applications/Bombom.app "$T"
R="$T/Contents/Resources"; mv "$R/app" "$R/app0"; mkdir "$R/app"; mv "$R/app0" "$R/app/app"; cp -R test "$R/app/test"
echo '{"name":"bombom-test","main":"test/main.js"}' > "$R/app/package.json"
TEST_OUT="$OUT" TEST_FLASH="$R/PepperFlashPlayer.plugin" "$T/Contents/MacOS/Electron" > "$OUT/log.txt" 2>&1 & p=$!
for _ in $(seq 100); do kill -0 $p 2>/dev/null || break; sleep 1; done
kill -9 $p 2>/dev/null
tail -30 "$OUT/log.txt"; echo; cat "$OUT/sonuc.txt" || fail=1
grep -q HATA "$OUT/sonuc.txt" && fail=1
exit $fail
