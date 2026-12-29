#!/bin/zsh
# A debugging session in one lock hold (at most 14 minutes): runs each *.sh put in $CC_JOBS, and lets go after 80 idle seconds.
# Cut off by the alarm, it stops its job too: a job left running would use the GPU outside the lock.
job=
under() { local p; for p in $(pgrep -P $1); do under $p; print $p; done; }
stop() { [ -n "$job" ] && kill -TERM $(under $job) $job 2>/dev/null; exit 142; }
trap stop ALRM TERM INT HUP
# A lost or hung graphics device stops the session: what is left of the job does not start (tools/gpu-safe/guard.mjs), nor do the jobs after it.
export GPU_LANE="${GPU_LANE:-inside-shells}"; GPU_JOB_STOP="$CC_JOBS/stopped"
idle=0
while [ -n "$GPU_STOP_FILE" ] && [ ! -e "$GPU_STOP_FILE" ] && [ ! -e "$GPU_JOB_STOP" ]; do
  f=$(ls "$CC_JOBS" | grep '\.sh$' | head -1)
  if [ -n "$f" ]; then idle=0; zsh "$CC_JOBS/$f" > "$CC_JOBS/${f%.sh}.log" 2>&1 & job=$!; wait $job; job=; mv "$CC_JOBS/$f" "$CC_JOBS/${f%.sh}.done"
  else [ $((idle++)) -ge ${CC_IDLE:-40} ] && break; sleep 2; fi
done
