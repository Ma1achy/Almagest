#!/bin/zsh
# Local only, never committed: my turn on the chip. usage: turn.sh JOBS..
export GPU_STOP_FILE="$LAB/tmp/gpu-stop"
exec zsh "${0:h}/gpu3.sh" "$@"
