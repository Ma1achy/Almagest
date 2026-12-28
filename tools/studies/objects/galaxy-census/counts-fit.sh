#!/bin/bash
# The census laws of small galaxies, fitted to Hubble's counts together with the mass functions, rates and quiet shares.
set -e
npx esbuild tools/studies/objects/galaxy-census/counts.ts --bundle --platform=node --format=esm --outfile=/tmp/counts.mjs
FIT=10 node --max-old-space-size=4000 /tmp/counts.mjs
