import type { Form, Sign } from './rows';
import { ink, type Dots } from './screen';

export const WIDE = 42, HIGH = 15;

const dust = (i: number, j: number) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5; return n - Math.floor(n); };
const grey = (v: number, c: readonly [number, number, number]) => ink('#' + c.map(x => Math.round(Math.min(1, Math.max(0, x * v)) * 255).toString(16).padStart(2, '0')).join(''));
const SKIN: Record<string, readonly [number, number, number]> = { rock: [.68, .56, .46], cloud: [.95, .85, .62], sea: [.36, .6, .92], ice: [.86, .93, 1], neptune: [.45, .68, .95], giant: [.95, .8, .58], soot: [.38, .34, .32], lava: [.95, .4, .16], moon: [.74, .74, .72], comet: [.8, .92, 1], hole: [1, .62, .28] };
const HEAT: Record<string, readonly [number, number, number]> = { 'red dwarf': [1, .55, .32], 'giant star': [1, .62, .36], 'white star': [.92, .95, 1], 'blue star': [.68, .8, 1] };
export function draw(d: Dots, s: Sign, x: number, y: number) {
  if (s.kind === 'hole') { for (let j = 1; j < HIGH - 1; j++) for (let i = 1; i < WIDE - 1; i++) { const u = i - 20.5, v = j - 7, r = Math.hypot(u, v), o = Math.hypot(u / 16, v / 1.8); if (r >= 3.4 && r < 4.6 || o < 1 && (r >= 3.4 || v > .4)) d.dot(x + i, y + j, grey(r < 4.6 ? 1 : 1.2 - o, SKIN.hole!)); } return; }
  if (s.kind === 'picture') { if (s.image) d.insets.push({ image: s.image, x: x + 1, y: y + 1, w: WIDE - 2, h: HIGH - 2 }); return; }
  const cx = 20.5, cy = 7, put = (i: number, j: number, v: number, c: readonly [number, number, number]) => { if (v > .06) d.dot(x + i, y + j, grey(v, c)); };
  if (s.form) { galaxy(d, s.form, x, y); return; }
  const star = s.kind === 'star', skin = star ? HEAT[s.heat ?? ''] ?? [1, .93, .78] : SKIN[s.kind] ?? SKIN.rock!, sun = s.sun ?? [-.6, -.35, .7];
  for (let j = 1; j < HIGH - 1; j++) for (let i = 1; i < WIDE - 1; i++) {
    const u = i - cx, v = j - cy, r = Math.hypot(u, v);
    if (s.kind === 'nebula') { const h = s.heat === 'planetary nebula' ? [.45, .95, .85] as const : s.heat === 'glowing nebula' ? [1, .5, .6] as const : [.95, .55, .4] as const, w = s.heat === 'glowing nebula' ? Math.exp(-((r / 6) ** 2)) : Math.exp(-(((r - 4.4) / 1.2) ** 2)) + .25 * Math.exp(-r / 3); put(i, j, w * (.5 + .7 * dust(i, j)), h); continue; }
    if (star) { put(i, j, r < 3 ? 1 : 2 / (r * r) + (Math.min(Math.abs(u), Math.abs(v)) < .6 && r < 6.5 ? .4 : 0), skin); continue; }
    const R = s.kind === 'moon' ? 4 : s.ring ? 4.6 : 5.5, z = R * R - r * r;
    if (s.ring) { const e = Math.hypot(u, v * 3.2 + u * .35); if (e > 6.5 && e < 12 && (z < 0 || v * 3.2 + u * .35 > 0)) { put(i, j, .8, [.95, .86, .7]); continue; } }
    if (z >= 0) { const l = Math.max(0, (u * sun[0]! + v * sun[1]! + Math.sqrt(z) * sun[2]!) / R); put(i, j, Math.max(.12, l) * (s.kind === 'giant' ? .85 + .15 * Math.cos(v * 2) : .9 + .2 * dust(i, j)), skin); }
    else if (s.kind === 'comet' && u > 0) put(i, j, Math.exp(-Math.abs(v) - u / 5), skin);
  }
}
function galaxy(d: Dots, g: Form, x: number, y: number) {
  const seen = Math.min(.5, Math.max(.13, Math.cos(g.tilt * Math.PI / 180))), tan = Math.tan(Math.max(6, g.pitchDeg) * Math.PI / 180);
  const light = (u: number, v: number, i: number, j: number): [number, number] => {
    if (g.bulge > .8) { const flat = g.bulgeFlat < .5 ? .3 : g.bulgeFlat, a = Math.hypot(u, v / flat) / (g.bulgeFlat < .5 ? 15 : 7.5); return [1.25 * Math.exp(-2.6 * a ** .8), 1]; }
    const X = u / 9.5, Y = v / 9.5 / seen, R = Math.hypot(X, Y), t = Math.atan2(Y, X), core = g.bulge * 6 * Math.exp(-Math.hypot(u, v / Math.max(seen, g.bulgeFlat * .8)) / (1 + 4 * g.bulge));
    const arm = g.arms ? (.5 + .5 * Math.cos(g.arms * (Math.log(Math.max(R, .05)) / tan - t))) ** 1.6 : 0, s = g.arms ? g.armStrength : 0, bar = g.bar > .35 ? g.bar * Math.exp(-((v / 1.1) ** 2)) * (Math.abs(X) < g.barLen * .8 ? 1 : 0) : 0;
    let disc = Math.exp(-R / .75) * (1 - s + 2.1 * s * arm) * (g.bar > .35 && R < g.barLen * .75 ? .45 : 1) * (g.ring > .3 && R < g.ringR ? 1 - .75 * g.ring : 1); disc *= 1 - g.flocc * .8 + g.flocc * 1.6 * dust(i, j);
    const ring = g.ring > .3 ? g.ring * .8 * Math.exp(-(((R - g.ringR) / .16) ** 2)) : 0, lane = seen < .3 && g.dust > .7 && Math.abs(v - .5) < .6 && Math.abs(u) < 14 ? .3 : 1, all = (core + disc + ring + bar) * lane;
    return [all * (R > 2 ? Math.max(0, 1 - (R - 2) * 3) : 1), Math.min(1, (core + bar) / Math.max(all, .01))];
  };
  for (let j = 1; j < HIGH - 1; j++) for (let i = 1; i < WIDE - 1; i++) {
    const u = i - 20.5, v = j - 7;
    let l: number, warm: number;
    if (g.merging) {
      const a = light((u + 7) * 1.7, (v - 1.5) * 1.5, i, j), b = light((7 - u) * 1.7, (1.5 + v) * 1.5, i, j), tail = (a: number, b: number) => a > -2 && a < 17 ? .35 * Math.exp(-(((b + 5.5 - (a + 2) ** 2 / 55) / .9) ** 2)) : 0;
      l = a[0] + b[0] + tail(u, v) + tail(-u, -v); warm = (a[0] * a[1] + b[0] * b[1]) / Math.max(l, .01);
    } else [l, warm] = light(u, v, i, j);
    if (l > .07) d.dot(x + i, y + j, grey(Math.min(1.1, l), [.74 + .26 * warm, .85 + .05 * warm, 1 - .26 * warm]));
  }
}
