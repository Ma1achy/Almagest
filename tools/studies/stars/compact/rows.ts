/** Rows of a neutron star at a scene's camera, for draw.py: node rows OUT ID WIDTH [light.f32 [points.f32]]. The last two put the study's own table of light and its own points in place of ours, so that the drawing alone is compared. */
import fs from 'node:fs';
import { neutronRows, glowRows, NeutronRows } from '../../../../src/kinds/cosmos/star/neutron';
import { COMPACT_PLACES } from '../../../../src/ui/place/index';
import { COMPACTS, type CompactName, type KeptCompact } from '../../../../src/universe/systems/stars/compact';
import { SUN_KG } from '../../../../src/universe/systems/record';
type V3 = [number, number, number];
const [out, id, width, light, points] = process.argv.slice(2), p = COMPACT_PLACES.find(x => x.id === id)!, k: KeptCompact = COMPACTS[p.system.compact as CompactName], { eye, look, up, fov } = p.view!;
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const f = unit(look.map((x, i) => x - eye[i]!) as V3), r = unit(cross(f, up)), u = cross(r, f), view = (v: readonly number[]): V3 => [dot(v, r), -dot(v, u), -dot(v, f)], a = 2 * Math.PI * k.turn;
const W = Number(width), H = Math.round(W * 9 / 16), bands = { channels: (p.bands?.um ?? [.62, .54, .45]).map(x => [[x, 1]]) as [number, number][][], z: 0 };
const s = { id: 'A', position: [0, 0, 0] as V3, radiusM: k.radius, temperatureK: k.temperature, compact: { star: k.compact, seed: 1, day: k.day, mass: k.mass * SUN_KG, axes: [Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 1], still: [1, 0, 0, 0, 1, 0, 0, 0, 1], since: 0n } };
const rows = neutronRows(s, 0, view, bands, 0n), glow = light && light !== '-' ? new Float32Array(new Uint8Array(fs.readFileSync(light)).buffer) : glowRows(bands);
if (points) { const q = new Float32Array(new Uint8Array(fs.readFileSync(points)).buffer), at = NeutronRows.float('point'); rows.fill(0, at, at + 560); for (let i = 0; i < q.length / 3; i++) rows.set(q.subarray(3 * i, 3 * i + 3), at + 4 * i); }
fs.mkdirSync(out!, { recursive: true }); fs.writeFileSync(`${out}/${id}.rows`, new Uint8Array(rows.buffer)); fs.appendFileSync(`${out}/${id}.rows`, new Uint8Array(glow.buffer, glow.byteOffset, glow.byteLength));
const far = Math.hypot(...eye), to = view(eye.map(x => -x / far));
fs.writeFileSync(`${out}/${id}.json`, JSON.stringify({ W, H, focal: W / (2 * Math.tan(fov * Math.PI / 360)), far, dir: to, white: p.bands?.white ?? 6500 }));
