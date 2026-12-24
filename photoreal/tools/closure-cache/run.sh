#!/bin/zsh
# run.sh <script.js> '<json>' ... from photoreal/. One lock hold, at most 15 minutes.
# A waiter whose ticket has vanished never gets the lock (seen three times): start that one again.
# LAB: the folder that holds tmp/ with the locks and results.
: "${LAB:?set LAB to the folder that holds tmp/}"
export CC_OUT="${CC_OUT:-$LAB/tmp/bakeoff/closure-cache}"
export TMPDIR="$CC_OUT/tmp"; mkdir -p "$TMPDIR"
MARK="$TMPDIR/acquired-$$"; rm -f "$MARK"
# One of these at a time: a run holds up to 3 GB of textures and two have lost the GPU process.
# QUEUE_NOW=1 skips this for exclusive or light runs, so they wait in the shared queue meanwhile.
ONE="$TMPDIR/one"; [ -n "$QUEUE_NOW" ] && ONE="$TMPDIR/one-$$"
while ! mkdir "$ONE" 2>/dev/null; do kill -0 $(cat "$ONE/pid" 2>/dev/null || echo $$) 2>/dev/null || rm -rf "$ONE"; sleep 2; done
echo $$ > "$ONE/pid"
while true; do
  zsh "$LAB/tmp/gpulock.sh" perl -e 'my $m = shift; open(my $f, ">", $m); close $f; alarm shift; exec @ARGV' "$MARK" 880 node "${CC_RUN:-tools/closure-cache/run.mjs}" "$@" &
  WAITER=$!
  trap 'kill -TERM $WAITER 2>/dev/null; rm -rf "$MARK" "$ONE"; exit 143' INT TERM HUP
  sleep 8; LOST=0
  while [ ! -e "$MARK" ] && kill -0 $WAITER 2>/dev/null; do
    if ls "$LAB/tmp/gpuq-v3" | grep -q -- "-$WAITER\$"; then LOST=0; else LOST=$((LOST+1)); fi
    [ $LOST -ge 5 ] && break
    sleep 3
  done
  if [ ! -e "$MARK" ] && kill -0 $WAITER 2>/dev/null; then echo "ticket lost, queueing again"; kill -TERM $WAITER; wait $WAITER; continue; fi
  wait $WAITER; RC=$?; rm -rf "$MARK" "$ONE"; exit $RC
done
