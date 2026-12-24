import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { GREEN, WHITE } from '../../../src/ui/screen';
import { dot, unit, type V3 } from '../../../src/ui/travel';
import { png, rig } from './rig';

const shot = (name: string, r: ReturnType<typeof rig>) => { r.m.told = null; r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/${name}.png`, png(r.dots)); } };
function above(height: number) {
  const r = rig(); r.m.attach(r.engine); r.engine.loadScene('two-suns'); r.engine.land(12, 30, height); for (let i = 0; i < 60 && r.engine.trip; i++) r.run(1);
  r.m.change({ marks: 1, marksSet: true }); r.m.wake(); r.m.turn('fly'); return r;
}
it('draws the horizon where the ground ends, tilted and lower with height', () => {
  for (const [height, down, roll] of [[2_000, 0, 0], [60_000, 30, 0], [60_000, 0, .5], [900_000, 180, 0]] as const) {
    const r = above(height), { engine: e, dots: d } = r; e.look(0, down); if (roll) r.run(roll, { roll: 1 }); e.halt(); shot(`horizon-${height}-${down}-${roll}`, r);
    const [right, below, back] = e.axes() as [V3, V3, V3], up = e.up(), k = e.focal() / e.session.camera.height * d.h, n = e.nearest()!, high = e.over(n).height, dip = -Math.acos(n.radiusM / (n.radiusM + high)), side = [dot(right, up), dot(below, up)], s = Math.hypot(...side), t = [-side[1]! / s, side[0]! / s];
    let seen = 0;
    // Along the line that leads to the ground, at three places beside the middle, the first white dot is the horizon.
    for (const q of [-90, -60, 60, 90]) {
      let best = 9, at = [0, 0];
      for (let v = -400; v < 400; v += .25) { const x = q * t[0]! + v * side[0]! / s, y = q * t[1]! + v * side[1]! / s, w = unit([0, 1, 2].map(i => x * right[i]! + y * below[i]! - k * back[i]!) as V3), off = Math.abs(Math.asin(dot(w, up)) - dip); if (off < best) { best = off; at = [d.w / 2 + x, d.h / 2 + y]; } }
      if (at[0]! < 2 || at[1]! < 2 || at[0]! > d.w - 3 || at[1]! > d.h - 3) continue;
      const near = [-1, 0, 1].some(a => [-1, 0, 1].some(b => d.data[Math.round(at[1]! + b) * d.w + Math.round(at[0]! + a)] === WHITE)); expect(near, `${height} m, ${q}`).toBe(true); seen++;
    }
    expect(seen, `${height} m`).toBeGreaterThan(1);
  }
});
it('puts green brackets, name and distance on what is ahead, and none round what fills the view', () => {
  const r = rig(); r.m.attach(r.engine); r.engine.loadScene('two-suns'); r.m.change({ marks: 1, marksSet: true }); r.m.wake(); r.m.turn('fly');
  const green = () => r.dots.data.reduce((n, c) => n + Number(c === GREEN), 0), t = r.engine.targets(), sun = t.find(x => x.kind.includes('tar'))!;
  r.engine.go(sun.id); r.run(.5); const p = r.engine.targets().find(x => x.id === sun.id)!; shot('aimed-trip', r); expect(p.at || green() < 400).toBeTruthy();
  r.engine.halt(); r.engine.go(sun.id); for (let i = 0; i < 60 && r.engine.trip; i++) r.run(1); r.m.turn('fly'); r.engine.look(20, 0); shot('aimed', r); expect(green()).toBeGreaterThan(20);
});
