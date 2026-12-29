#!/bin/zsh
# commit.sh MESSAGE_FILE: commit src/tests without the temporary debugging lines.
cd "$LAB/rosse-worktrees/exp-nebulae"
git add photoreal/src photoreal/tests
python3 - <<'P'
import re,subprocess
for f in ['photoreal/src/photometric/volume/hii-gpu.ts','photoreal/src/photometric/renderer.ts']:
    s=open(f).read()
    t=re.sub(r"    \(globalThis as any\)\.__hiiRows = async.*?\n    \};\n","",s,flags=re.S)
    t=re.sub(r"[^\n]*TEMP-DEBUG[^\n]*\n","",t)
    h=subprocess.run(['git','hash-object','-w','--stdin'],input=t.encode(),capture_output=True).stdout.decode().strip()
    subprocess.run(['git','update-index','--cacheinfo','100644',h,f],check=True)
P
git diff --cached | grep -n "TEMP-DEBUG\|__neb" ; git commit -q -F "$1"; git log --oneline -1; git status --short | grep -v '??'
