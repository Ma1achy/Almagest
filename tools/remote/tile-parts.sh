#!/bin/bash
# Where the time of one tile of the web goes, on one core.
set -e
npx esbuild tools/universe/tile-parts.ts --bundle --platform=node --format=esm --outfile=/tmp/parts.mjs
node --max-old-space-size=3000 /tmp/parts.mjs
