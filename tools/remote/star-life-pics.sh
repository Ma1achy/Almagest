#!/bin/bash
# Star life on a machine without a graphics chip: the rooms of cells and the growth by the body pass alone, then the Petrova line through the whole renderer. Results in out/.
set -uo pipefail
npx playwright install --with-deps chromium-headless-shell > /tmp/browser.log 2>&1 || tail -20 /tmp/browser.log
lscpu | grep -E '^CPU\(s\)|Model name'
cat > /tmp/rooms.json <<'J'
[{"id":"cell","scene":"astrophage-cell","paths":160,"seconds":150},{"id":"dividing","scene":"astrophage-cell-dividing","paths":160,"seconds":150},{"id":"burst","scene":"astrophage-cell-burst","paths":160,"seconds":240},{"id":"cells","scene":"astrophage-cells","paths":160,"seconds":200},
{"id":"quarry-inside","scene":"quarry-inside","width":160,"height":100,"seconds":300},{"id":"taumoeba","scene":"taumoeba","paths":160,"seconds":240},{"id":"taumoeba-dead","scene":"taumoeba-dead","width":160,"height":200,"paths":160,"seconds":150},{"id":"cell-own-heat","scene":"astrophage-cells-four","width":200,"height":200,"paths":60,"um":[8,8,8],"seconds":60},{"id":"cell-line","scene":"astrophage-cells-four","width":200,"height":200,"paths":60,"um":[26,26,26],"seconds":60}]
J
cat > /tmp/star.json <<'J'
[{"id":"bloom","scene":"astrophage-bloom","width":200,"height":200,"seconds":300},{"id":"near","scene":"astrophage-near","width":240,"height":150,"seconds":420},{"id":"quarry-first","scene":"quarry-first","width":240,"height":240,"seconds":300},{"id":"quarry-early","scene":"quarry-early","width":240,"height":240,"seconds":300}]
J
cat > /tmp/line.json <<'J'
[{"id":"petrova-line","system":"petrova-line","width":320,"height":180},{"id":"petrova-sparks","system":"petrova-sparks","width":320,"height":180},{"id":"petrova-veils","system":"petrova-veils","width":320,"height":180}]
J
timeout 2100 node tools/star-life/alone.mjs out/rooms /tmp/rooms.json; echo "rooms: exit $?"
timeout 1500 node tools/star-life/alone.mjs out/star /tmp/star.json; echo "star: exit $?"
SOFTWARE=1 timeout 1500 node tools/body/capture.mjs out/line /tmp/line.json; echo "line: exit $?"
rm -rf out/*/vite*; ls -la out/*
# Red when a picture is missing.
none=0; for p in rooms/{cell,dividing,burst,cells,taumoeba,taumoeba-dead,cell-own-heat,cell-line,quarry-inside}.f32 star/{bloom,near,quarry-first,quarry-early}.f32 line/{petrova-line,petrova-sparks,petrova-veils}.png; do [ -s "out/$p" ] || { echo "no picture: $p"; none=1; }; done; exit $none
