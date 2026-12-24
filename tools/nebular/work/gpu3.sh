#!/bin/zsh
# gpu3.sh JOBS..: captures through the shared guard, each its own turn. GPU_STOP_FILE must name the shared stop file. The first stop ends them all.
B="$LAB/tmp/bakeoff/nebulae"; export TMPDIR="$LAB/tmp/tmpdir" GPU_JOB_STOP="$B/scratch/job-stop-$$"; cd "$B/next/photoreal"
[[ -n "$GPU_STOP_FILE" ]] || { echo "GPU_STOP_FILE is not set"; exit 86; }
for k in "$@"; do
  python3 -c "import json,os,sys; sys.exit(any(not os.path.exists(v['root']+'/headless.html') for v in json.load(open(sys.argv[1]))))" "$B/shots/$k.json" || { echo "$k: its copy of the code is gone"; exit 1; }
  zsh "$LAB/tmp/gpulock.sh" perl -e 'alarm shift; exec @ARGV' 890 node tools/studies/_neb_capture.mjs "$B/shots/out-$k" "$B/shots/$k.json" 2>&1 | cut -c1-700; r=${pipestatus[1]}
  [[ $r == 0 ]] || { echo "$k: exit $r, no more"; exit $r; }
done
