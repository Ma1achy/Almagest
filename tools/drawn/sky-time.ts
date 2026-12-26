/** How long the first engine's deep field takes for one turn of the eye, on the processor: node tools/drawn/run.mjs tools/drawn/sky-time.ts */
import { FirstSky, type FirstSheets } from '../../src/photometric/drawn/first/scene';
import { firstDots } from '../../src/photometric/drawn/first/dots';
import { penRows, stampRows } from '../../src/photometric/drawn/first/placed';
import { eyeOf } from '../../src/photometric/drawn/first/sky-marks';
import { drawnUniform } from '../../src/photometric/drawn/stage';
import { cameraEye, defaultCamera } from '../../src/core/camera';
import { findScenario } from '../../src/photometric/presets';
import { readFileSync } from 'node:fs';
const json = (n: string) => JSON.parse(readFileSync(`public/drawn/${n}.json`, 'utf8')), sheets: FirstSheets = { strokes: json('strokes'), penlines: json('penlines'), dots: firstDots(json('dots')), cores: json('cores'), sketches: json('sketches') };
for (const [w, h] of [[1512, 860], [3024, 1890]] as const) for (const [name, field] of [['spiral', .35], ['deep_field', 1]] as const) {
  const t0 = performance.now(), s = findScenario(name), sky = new FirstSky(s.params, field, sheets, []), t1 = performance.now(), took: number[] = []; let marks = 0;
  for (let i = 0; i < 60; i++) { const cam = { ...defaultCamera(w, h), inclDeg: 30 + i / 2, azDeg: 2 * i, zoom: s.camera.zoom }, home = Math.max(.5, Math.hypot(...cameraEye(cam))), a = performance.now(), p = sky.view(eyeOf(drawnUniform(cam, { mode: 'ink' }, w, h, 0, 0, 512), w, h, home)), n = penRows(p).rows.length + stampRows(p, 'dots', 64, 32, []).rows.length + stampRows(p, 'knots', 48, 16).rows.length; took.push(performance.now() - a); marks = Math.max(marks, n / 24); }
  took.sort((a, b) => a - b); console.log(`${name}, field ${field}, ${w} x ${h}: made in ${Math.round(t1 - t0)} ms; a view: middle ${took[30]!.toFixed(1)} ms, nine tenths ${took[54]!.toFixed(1)} ms, most ${took[59]!.toFixed(1)} ms; at most ${marks} marks`);
}
