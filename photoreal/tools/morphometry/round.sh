#!/bin/zsh
# One round for the engine in this worktree: build, draw, measure, votes, gaps, sheets. Resumable.
#   zsh round.sh NAME [COUNT] [PATCH.json]      from anywhere; results in $G/rounds/NAME
# Reads the real side as it stands in $G/tables (real_votes.parquet). GPU and processor only through the shared locks.
. "$LAB/tmp/galaxy-fit/env.sh"
N=$1; C=${2:-300}; X=$3; O="$G/rounds/$N"; mkdir -p "$O"; cd "$W/photoreal"
SHA=$(git rev-parse HEAD:photoreal/src); [ -f "$O/sha" ] && [ "$(cat "$O/sha")" != "$SHA" ] && { echo "round $N belongs to another engine"; exit 1; }
echo $SHA > "$O/sha"
B="$G/builds/$SHA"; [ -f "$O/same.jsonl" ] || cp "$G/smoke/a.jsonl" "$O/same.jsonl"
[ -f "$B/headless.html" ] || cpu node_modules/.bin/vite build --configLoader runner --config "$M/vite.config.mjs" --outDir "$B" > "$O/build.log" 2>&1 || exit 1
[ -f "$O/plan.jsonl" ] || node "$M/render.mjs" --plan "$G/tables/conditions.json" "$O/plan.jsonl" $C 20261223
[ -f "$O/bright.jsonl" ] || node "$M/render.mjs" --plan "$G/tables/conditions_bright.json" "$O/bright.jsonl" $((C / 2)) 515
[ -f "$O/near.jsonl" ] || node "$M/render.mjs" --plan "$G/tables/conditions.json" "$O/near.jsonl" 60 77 near
for part in same near plan bright; do for i in {1..40}; do
  want=$(wc -l < "$O/$part.jsonl"); have=$(ls "$O/$part" 2>/dev/null | grep -c 'json$'); [ $have -ge $want ] && break
  [ -n "$MY_TURN" ] || { echo "$part: $have of $want drawn; the rest waits for a turn on the graphics chip (MY_TURN=1)"; exit 1; }
  # Any stop ends the round: a lost device or a slow piece is looked at, never tried again by itself.
  gpu 590 node "$M/render.mjs" "$B" "$O/$part.jsonl" "$O/$part" 480 $X >> "$O/draw.log" 2>&1 || { echo "drawing ended with $?"; tail -5 "$O/draw.log"; exit 1; }
done
  # Another engine than that of the first draws: said before old and new are ever mixed.
  [ $part = same ] && { "$PY" "$M/same.py" "$G/smoke/one" "$O/same" | tee "$O/same.txt" ; [ $pipestatus[1] = 0 ] || { echo "this engine draws the old galaxies differently: see $O/same.txt"; [ -n "$GO_ON" ] || exit 1; }; }
done
"$JPY" - "$O" <<'P'
import glob, json, sys, pandas as pd
O = sys.argv[1]
d = [json.load(open(f)) for f in sorted(glob.glob(O + '/plan/*.json') + glob.glob(O + '/bright/*.json'))]
d = [x for x in d if not x.get('fault')]
pd.DataFrame([dict(id=x['id'], path=f"{O}/{'bright' if x['id'].startswith('515-') else 'plan'}/{x['id']}.scene.f32", fwhm=x['fwhm']) for x in d]).to_csv(O + '/list.csv', index=False)
pd.DataFrame([dict(id=x['id'], path=f"{O}/{'bright' if x['id'].startswith('515-') else 'plan'}/{x['id']}.planned.scene.f32", fwhm=x['fwhm']) for x in d]).to_csv(O + '/list_planned.csv', index=False)
pd.DataFrame([dict(id=x['id'], path=f"{O}/shape/{x['id']}.npy") for x in d]).to_parquet(O + '/stamps.parquet')
P
for s in shape:list shape_planned:list_planned; do for i in {1..20}; do cpu perl -e 'alarm shift; exec @ARGV' 600 "$PY" "$M/sample.py" "$O/${s#*:}.csv" "$O/${s%:*}" 420 "$G/tables/skies.npy" > "$O/${s%:*}.log" 2>&1; tail -1 "$O/${s%:*}.log" | grep -q "parts left 0" && break; done; done
cpu "$JPY" "$M/sizes.py" "$G/tables/corpus.parquet" "$G/tables/catalogue.parquet" "$O" | tee "$O/sizes.txt"
export OMP_NUM_THREADS=4 PYTHONPATH="$M:$MORPHOMETRY_MODEL/src"
cpu perl -e 'alarm shift; exec @ARGV' 600 "$JPY" "$M/embed.py" "$G/enc/encoder_ep6.0.pt" "$O/stamps.parquet" "$O/emb" 480 cpu 8 > "$O/emb.log" 2>&1
cpu perl -e 'alarm shift; exec @ARGV' 600 "$JPY" "$M/compare_round.py" "$G/tables/real_votes.parquet" "$O" || exit 1
[ -f "$O/near.csv" ] || cpu "$PY" "$M/near.py" "$LAB/refs/real-galaxies/sample" "$O/near" "$O/near.csv" "$O/near.npz"
"$JPY" "$M/near.py" sheet "$O/near.npz" "$O/near.png"
echo "round $N done: $O"
