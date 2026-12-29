/** Rows of a star of gas at a scene's camera, for draw-gas.py: node gas-rows OUT ID WIDTH HEIGHT LINES [light.f32]. LINES 0: its lines left out; 1: the first family in red, the second in green, each at 1, every black body at 1 as well; 2: those black bodies alone, to be taken off again. The last: the study's own table of light in place of ours. */
import fs from 'node:fs';
import { gasRows, GasRows } from '../../../src/photometric/body/gas-star';
import { glowRows } from '../../../src/photometric/body/neutron';
import { GASSY_PLACES } from '../../../src/ui/places';
import { GASSY, gassySystem, type GassyName } from '../../../src/universe/systems/gassy';
type V3 = [number, number, number];
const [out, id, width, height, lines, light] = process.argv.slice(2), p = GASSY_PLACES.find(x => x.id === id)!, k = GASSY[p.system.compact as GassyName], { eye, look, up, fov } = p.view!, b = gassySystem(p.system as never).bodies[0]!;
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);
const f = unit(look.map((x, i) => x - eye[i]!) as V3), r = unit(cross(f, up)), u = cross(r, f), view = (v: readonly number[]): V3 => [dot(v, r), -dot(v, u), -dot(v, f)], W = Number(width), H = Number(height), bands = { channels: [.62, .54, .45].map(x => [[x, 1]]) as [number, number][][], z: 0 };
const s = { id: 'A', position: [0, 0, 0] as V3, radiusM: b.radius, temperatureK: b.temperature, gassy: { gas: k.gas, seed: k.seed, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], mass: b.mass, day: b.day, t: k.t, since: 0n } };
const rows = gasRows(s as never, 0, view, bands, 0n), glow = light ? new Float32Array(new Uint8Array(fs.readFileSync(light)).buffer) : glowRows(bands), at = GasRows.float('red');
if (light) { rows.set([1, 1, 1], GasRows.float('hue')); rows.set(lines === '1' ? [1, 0, 0] : [0, 0, 0], at); rows.set(lines === '1' ? [0, 1, 0] : [0, 0, 0], GasRows.float('blue')); }
// The study keeps a nebula's three lights apart and at 1: its lines, its lit side and the starlight it scatters.
if (light && k.gas.kind === 'nebula') rows.set([1, 1], GasRows.float('a') + 2);
if (light && (lines !== '0' || k.gas.kind === 'nebula')) glow.fill(0);      // its rows are logarithms
fs.writeFileSync(`${out}/${id}.rows`, new Uint8Array(rows.buffer)); fs.appendFileSync(`${out}/${id}.rows`, new Uint8Array(glow.buffer, glow.byteOffset, glow.byteLength));
const far = Math.hypot(...eye); fs.writeFileSync(`${out}/${id}.json`, JSON.stringify({ focal: W / (2 * Math.tan(fov * Math.PI / 360)), far, dir: view(eye.map(x => -x / far)), kelvin: k.kelvin }));
