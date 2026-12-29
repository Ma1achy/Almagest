#!/usr/bin/env bash
# Prints one place of one generated world. Throwaway: never joins.
set -euo pipefail
mkdir -p out
node --import ./tools/remote/hook.mjs --experimental-transform-types --no-warnings tools/remote/hole.mts | tee out/hole.txt
