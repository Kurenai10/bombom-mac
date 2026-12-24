#!/bin/bash
# DMG'yi tarayıcıdan indirilmiş gibi işaretleyip çift tıklamış gibi açar.
f="$1"; n="$2"; mkdir -p test-out; sw_vers -productVersion; uname -m
xattr -w com.apple.quarantine "0083;$(printf %x $(date +%s));Safari;$(uuidgen)" "$f"
b=$(ls /Volumes | sort); open "$f"; echo "open: $?"
for i in $(seq 25); do sleep 1; v=$(comm -13 <(echo "$b") <(ls /Volumes | sort) | head -1); [ -n "$v" ] && break; done
sleep 2; screencapture -x "test-out/$n-dmg.png"
if [ -z "$v" ]; then echo "HATA $n: çift tıklama açmadı"
  log show --last 1m --predicate 'process CONTAINS "iskImage" OR process == "syspolicyd" OR process CONTAINS "diskimages"' --style compact 2>/dev/null | grep -iE "error|fail|deny|reject|quarantine" | tail -15
  exit 1; fi
echo "OK   $n: açıldı /Volumes/$v ($i sn)"; ls -la "/Volumes/$v"
spctl -a -vv -t exec "/Volumes/$v/Bombom.app" 2>&1 | head -4
(open "/Volumes/$v/Bombom.app" 2>&1 | head -3) & sleep 12; screencapture -x "test-out/$n-app.png"
pkill -f Contents/MacOS/Electron; hdiutil detach "/Volumes/$v" -force; exit 0
