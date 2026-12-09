// @ts-check
/**
 * `npm run vectors:camera`: writes tests/vectors/camera.json, the record of v21's own camera
 * functions evaluated by tools/camera-vectors-lib.js (see there for what is covered). The test
 * compares the engine against the library live, not against this file: V8's trig differs in the
 * last bit between platforms, so the file is the record of the platform that wrote it.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CAMERA_VECTORS } from './camera-vectors-lib.js';

const OUT = resolve(import.meta.dirname, '..', 'tests/vectors/camera.json');
const { cases, ...head } = CAMERA_VECTORS;
// one camera per line, so a change shows in a diff
writeFileSync(
  OUT,
  `${JSON.stringify(head).slice(0, -1)},\n"cases":[\n${cases.map((c) => JSON.stringify(c)).join(',\n')}\n]}\n`,
);
console.log(`${String(cases.length)} cameras → ${OUT}`);
