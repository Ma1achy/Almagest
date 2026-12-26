import { inks, mapColours, trail } from './map-ink';
import { expect, it } from 'vitest';
import { MILKY_WAY_SCENARIO_ID } from '../../../src/makers/galaxy/milky-way';
import { GREEN, WHITE, measure } from '../../../src/ui/screen';
import { fitsMap, rim } from '../../../src/ui/chart';
import { drawOrbits } from '../../../src/ui/map-lines';
import { lookUniform } from '../../../src/engine/gpu/look';
import { LOOKS } from '../../../src/engine/camera/graph/looks';
import { starsRound } from './held-stars';
import { rig } from './rig';

function begun(scene: string) { const r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene(scene); r.run(20); r.m.wake(); r.m.act('map'); r.engine.toStep(1); r.m.wake(); return r; }
/** Dots of a colour in a square about a place of the picture. */
const count = (r: ReturnType<typeof begun>, at: readonly number[], half: number, colour: number) => { const k = r.dots.w / r.session.camera.width, x = Math.round(at[0]! * k - .5), y = Math.round(at[1]! * k - .5); let n = 0; for (let j = y - half; j <= y + half; j++) for (let i = x - half; i <= x + half; i++) if (i >= 0 && j >= 0 && i < r.dots.w && j < r.dots.h && r.dots.data[j * r.dots.w + i] === colour) n++; return n; };

it('shows you as a ring', () => {
  const r = begun('system:1719'); r.draw(); const at = r.engine.project(r.engine.you()!)!; expect(count(r, at, 7, WHITE)).toBeGreaterThan(12);
});
it('draws the orbits of a made system from its record, and names what is chosen between green brackets', () => {
  const r = begun('system:1719'), ways = r.engine.systemMap()!.orbits; expect(ways.length).toBeGreaterThan(0); expect(r.engine.rings().map(x => x[0]).sort()).toEqual(ways.filter(o => o.kind === 'planet' || o.kind === 'star').map(o => o.name).sort());
  r.draw(); for (let i = 0; i < 12 && !r.engine.targets().find(t => t.id === r.m.mapPick?.id)?.at; i++) r.m.press('right');
  const t = r.engine.targets().find(x => x.id === r.m.mapPick?.id)!; expect(t.at).toBeTruthy(); r.draw(); expect(count(r, t.at!, 12, GREEN)).toBeGreaterThan(8);
});
it('has no orbits where the engine knows none', () => { const r = begun('two-suns'); expect(r.engine.systemMap()).toBeNull(); r.draw(); });
it('draws every orbit in its own colour: dotted ahead of the body, solid and fading behind it', () => {
  const r = begun('system:1719'); r.m.mapPick = null; r.m.rest(); r.draw();
  const k = 720 / r.session.camera.width;
  let checked = 0;
  for (const o of r.engine.systemMap()!.orbits.filter(x => x.kind === 'planet')) {
    const colour = mapColours(r.engine).get(o.id)!, planetFades = new Set(trail(colour));
    const way = o.points.map(p => r.engine.project(p)).map(p => p && [p[0] * k - .5, p[1] * k - .5] as [number, number]);
    if (way.some(p => !p || p[0] < 2 || p[1] < 2 || p[0] > 717 || p[1] > 440)) continue;
    let length = 0; for (let i = 1; i < way.length; i++) length += Math.hypot(way[i]![0] - way[i - 1]![0], way[i]![1] - way[i - 1]![1]);
    if (length < 60) continue;
    const half = (way.length - 1) >> 1;
    const sampleHalf = (from: number, to: number, match: (c: number) => boolean) => {
      const seen = new Set<number>(); let segLen = 0;
      for (let i = from + 1; i <= to; i++) {
        const a = way[i - 1]!, b = way[i]!; segLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let u = 0; u <= 1; u += .04) {
          const x = Math.round(a[0] + (b[0] - a[0]) * u), y = Math.round(a[1] + (b[1] - a[1]) * u);
          if (match(r.dots.data[y * 720 + x]!)) seen.add(y * 720 + x);
        }
      }
      return { density: seen.size / segLen, seen };
    };
    const ahead = sampleHalf(0, half, c => c === colour);
    const behind = sampleHalf(half, way.length - 1, c => planetFades.has(c));
    expect(ahead.density, o.name + ' ahead dotted').toBeGreaterThan(.08);
    expect(ahead.density, o.name + ' ahead dotted').toBeLessThan(.4);
    expect(behind.density, o.name + ' behind solid').toBeGreaterThan(.65);
    r.dots.clear(); drawOrbits(r.dots, r.engine, [o]);
    const alphaNear = (idx: number) => {
      const p = way[idx]!, x0 = Math.round(p[0]), y0 = Math.round(p[1]); let best = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const c = r.dots.data[(y0 + dy) * 720 + (x0 + dx)]!; if (planetFades.has(c)) best = Math.max(best, c >>> 24); }
      return best;
    };
    expect(alphaNear(way.length - 2), o.name + ' bright behind body').toBeGreaterThan(alphaNear(half + 2));
    checked++; r.draw();
  }
  expect(checked).toBeGreaterThan(0);
});
it('keeps fitsMap for distance rings while clipping wide system orbits so they stay visible at a planet', () => {
  const r = begun('system:1719'), W = r.session.camera.width, ways = r.engine.systemMap()!.orbits.map(o => ({ o, way: o.points.map(p => { const q = r.engine.project(p); return q && [q[0], q[1]] as [number, number]; }) }));
  expect(ways.filter(x => x.o.kind === 'planet').every(x => fitsMap(x.way, W))).toBe(true);
  const suns = ways.filter(x => x.o.kind === 'star'); expect(suns.length).toBeGreaterThan(0); expect(suns.some(x => fitsMap(x.way, W))).toBe(false);
  r.engine.toStep(0); r.engine.look(150, 0); r.m.mapPick = null; r.m.rest(); r.draw();
  const planetSet = inks(r.engine, 'planet'), starSet = inks(r.engine, 'star');
  expect(r.dots.data.some(c => planetSet.has(c))).toBe(true);
  expect(r.dots.data.some(c => starSet.has(c))).toBe(true);
});
it('has the words and signs of the drawing: what it is of, next, in or out, and the way back', () => {
  const r = begun('system:1719'), words = () => r.draw().zones.filter(z => z.id.startsWith('line-')).map(z => z.label), signs = () => r.draw().zones.filter(z => /^(mode|tool)-/.test(z.id)).map(z => z.id);
  expect(words()).toEqual(['Next', 'In', 'Out', 'Back']); expect(signs()).toHaveLength(2); expect(signs()).toContain('tool-map');
  while (r.engine.mapStep) { const was = r.engine.mapStep; r.m.press('up'); r.m.wake(); expect(r.engine.mapStep).toBeLessThan(was); } expect(r.m.state()[0]).not.toBe(''); expect(words()).toEqual(['Next', 'Out', 'Back']);
  while (r.engine.mapStep < 1) { r.m.press('down'); r.m.wake(); }
  r.m.ringUp(); expect(signs().length).toBeGreaterThan(8);
});
it('gives the length of its bar at the middle of the map', () => {
  for (const scene of ['system:1719', 'two-suns']) {
    const r = begun(scene), e = r.engine, suns = new Set(e.systemMap()?.orbits.filter(o => o.kind === 'star').map(o => o.name)), ways = e.rings().filter(x => !suns.has(x[0])).map(x => x[1]), way = ways[ways.length - 1]!, c = r.session.camera, across = (i: number) => { let far = 0; for (let k = 0; k < 48; k++) far = Math.max(far, Math.abs(i ? e.project(way(k / 24 * Math.PI))![0] - e.project(way((k / 24 + 1) * Math.PI))![0] : Math.hypot(...way(k / 24 * Math.PI).map((v, j) => v - way((k / 24 + 1) * Math.PI)[j]!)))); return far; };
    const share = across(1) * e.perPixel() / across(0); expect(share, scene + ' ' + c.width).toBeGreaterThan(.85); expect(share, scene).toBeLessThan(1.2);
  }
});
it('is turned and brought nearer about its middle in the star system too, and leaves the speed of flight alone', () => {
  const r = begun('system:1719'), e = r.engine, c = r.session.camera, mid = () => { const w = e.systemMap()!.orbits.find(o => o.kind === 'planet')!.points; return e.project([0, 1, 2].map(i => w.slice(0, -1).reduce((a, p) => a + p[i]!, 0) / (w.length - 1)) as [number, number, number])!; }, before = mid(), speed = c.flySpeed;
  expect(e.mode).toBe('orbit'); e.look(200, 0); const turned = mid(); expect(Math.hypot(turned[0] - before[0], turned[1] - before[1])).toBeLessThan(.05 * c.width);
  e.approach(.8); r.run(3); expect(mid()[2]).toBeLessThan(.6 * before[2]); expect(c.flySpeed).toBe(speed);
});
it('forgets where the map was opened once one has gone somewhere from it', () => {
  const r = begun('system:1719'), ways = r.engine.systemMap()!.orbits, t = r.engine.targets().find(x => x.at && ways.some(o => o.id === x.id && o.kind === 'planet'))!; r.m.mapPick = { id: t.id, name: t.name, distance: 1 }; r.m.goPick(); if (r.m.journey!.list) r.m.duty().right[1]!(false); expect(r.engine.mapped).toBe(false); expect(r.engine.you()).toBeNull();
});
it('neither names nor chooses what the globe hides', () => {
  const r = begun('system:1719'), e = r.engine; e.toStep(0); const b = e.sphere(e.nearest()!.id)!, eye = (e as unknown as { here(): { offset: number[] } }).here().offset, on = (k: number) => b.position.map((x, i) => x + (x - eye[i]!) * k) as [number, number, number];
  expect(e.hides(on(3))).toBe(true); expect(e.hides(on(-.9))).toBe(false); expect(e.hides(b.position)).toBe(false);
  e.toStep(1); expect(e.hides(on(3))).toBe(false);
});
it('names a line of the globe at its right edge', () => {
  const ring = Array.from({ length: 73 }, (_, i) => [Math.cos(i * 5 * Math.PI / 180), Math.sin(i * 5 * Math.PI / 180), 0] as [number, number, number]);
  for (const turn of [0, 18, 36, 54]) { const way = [...ring.slice(turn, 72), ...ring.slice(0, turn + 1)]; expect(rim(way, p => p[1] < -1e-9, p => [100 * p[0], 0])![0], String(turn)).toBeGreaterThan(98); }
});
it('is fitted again to a window of another shape', () => {
  const r = begun('system:1719'), e = r.engine, c = r.session.camera; e.toStep(0); [c.width, c.height] = [390, 844]; e.fitMap(); const across = 2 * e.size(e.nearest()!.id) * 844; expect(across).toBeGreaterThan(200); expect(across).toBeLessThan(390);
});
it('takes the world nearest to the finger, not the one nearest to the eye', () => {
  const r = begun('system:1719'), e = r.engine, [a, b] = e.targets().filter(t => t.at); e.targets = () => [{ ...a!, at: [400, 300] }, { ...b!, at: [414, 300] }]; e.size = () => 0;
  r.m.point([412, 300]); expect(r.m.mapPick?.id).toBe(b!.id); r.m.point([402, 300]); expect(r.m.mapPick?.id).toBe(a!.id);
});
it('shows a world with its north up', () => {
  for (const scene of ['system:1719', 'system:7', 'two-suns']) { const r = begun(scene), e = r.engine; e.toStep(0); const top = (name: string) => { const p = e.globe().lines.find(l => l.name === name)!.points.map(q => e.project(q)![1]); return p.reduce((a, b) => a + b, 0) / p.length; }; expect(top('60° N'), scene).toBeLessThan(top('60° S')); }
});
it('lets the clock run on after the map, if it ran before', () => {
  for (const ran of [true, false]) { const r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene('system:1719'); r.run(5); r.engine.playing = ran; r.m.wake(); r.m.act('map'); r.m.act('map'); expect(r.engine.mapped).toBe(false); expect(r.engine.playing).toBe(ran); }
});
it('reaches 22 points round a finger, whatever the screen', () => {
  const r = begun('system:1719'), c = r.session.camera, e = r.engine; [c.width, c.height] = [1170, 2532]; e.fitMap(); const old = globalThis.innerWidth; Object.assign(globalThis, { innerWidth: 390 });
  try {
    r.m.hands.use('touch'); const all = e.targets().filter(t => t.at), t = all.reduce((a, b) => a.at![1] < b.at![1] ? a : b); r.m.point([t.at![0], t.at![1] - 60]); expect(r.m.mapPick?.id).toBe(t.id); r.m.point([t.at![0], t.at![1] - 80]); expect(r.m.mapPick).toBeNull();
  } finally { if (old === undefined) Reflect.deleteProperty(globalThis, 'innerWidth'); else Object.assign(globalThis, { innerWidth: old }); }
});
it('puts no name under the wheel or the line of words', () => {
  const r = begun('system:1719'), e = r.engine, k = r.session.camera.width / 720, said: [string, number, number][] = [], real = r.dots.text.bind(r.dots), t = e.targets().find(x => x.at)!;
  r.dots.text = ((text: string, x: number, y: number, c?: number) => { said.push([text, x, y]); return real(text, x, y, c); }) as typeof r.dots.text; const list = e.targets.bind(e);
  for (const [x, y] of [[660, 400], [500, 424], [620, 360]]) { e.targets = () => list().filter(q => q.id === t.id).map(q => ({ ...q, name: 'Somewhere', at: [x! * k, y! * k] as [number, number] })); said.length = 0; r.draw(); for (const [, X, Y] of said.filter(q => q[0] === 'Somewhere')) { expect(X + 45 > 594 && Y + 10 > 336, `${X} ${Y}`).toBe(false); expect(Y + 10 > 414 && Y < 430, `${X} ${Y}`).toBe(false); } }
});
it('switches at once in both directions with no travelling, and draws its lines on the first picture', () => {
  const r = rig(720, 450);
  r.m.attach(r.engine); r.engine.loadScene('system:1719'); r.run(5); r.m.wake();
  r.m.act('map'); r.draw();
  expect(r.engine.mapped).toBe(true);
  expect(r.m.state()[0]).not.toBe('Map');
  expect(r.engine.trip).toBeNull();
  const planetSet = inks(r.engine, 'planet');
  expect(r.dots.data.some(c => planetSet.has(c))).toBe(true);
  r.engine.toStep(1);
  expect(r.engine.trip).toBeNull(); expect(r.engine.mapStep).toBe(1);
  r.m.act('map');
  expect(r.engine.trip).toBeNull(); expect(r.engine.mapped).toBe(false);
});
it('names a circle of distance right beside it, or not at all', () => {
  for (const [w, h] of [[260, 563], [720, 450]] as const) {
    const r = rig(w, h), said: [string, number, number][] = [], real = r.dots.text.bind(r.dots); r.session.camera.width = w * 3; r.session.camera.height = h * 3; r.dots.text = ((t: string, x: number, y: number, c?: number) => { said.push([t, x, y]); return real(t, x, y, c); }) as typeof r.dots.text;
    r.m.attach(r.engine); r.engine.loadScene(MILKY_WAY_SCENARIO_ID); r.run(3); r.m.wake(); r.m.act('map'); said.length = 0; r.draw(); let seen = 0;
    for (const [label, way] of r.engine.rings()) for (const [, x, y] of said.filter(q => q[0] === label)) { seen++; const p = r.engine.project(way(.6))!, near = p[0] / 3 < x ? x : x + measure(label); expect(Math.hypot(near - p[0] / 3, y + 4 - p[1] / 3), label).toBeLessThan(7); }
    expect(seen).toBeGreaterThan(1);
  }
});
it('draws a sun small on the map, and only there', () => {
  const r = begun('system:1719'), g = r.session.renderer as unknown as { glareMost: number }; r.engine.pass(1 / 30); expect(g.glareMost).toBeGreaterThan(0); expect(lookUniform(LOOKS.signature, 945, 1, undefined, undefined, undefined, g.glareMost)[63]).toBe(g.glareMost); expect(lookUniform(LOOKS.signature, 945, 1)[63]).toBe(0);
  r.m.act('map'); expect(g.glareMost).toBe(0);
});
it('is one zoom from the world to its galaxy: no leap, and what one leaves stays in the picture', () => {
  const r = begun('system:1719'), e = r.engine; e.toStep(0); const id = e.mapWorld, seen: number[] = [], c = r.session.camera; let was = e.project(e.sphere(id)!.position)!;
  for (let i = 0; i < 400 && e.mapStep < 3; i++) {
    e.approach(-.12); r.run(.5); const now = e.project(e.sphere(id)!.position)!; if (seen[seen.length - 1] !== e.mapStep) seen.push(e.mapStep);
    expect(now[2], 'farther ' + i).toBeGreaterThan(was[2]); expect(Math.abs(now[0] - c.width / 2), 'in the picture ' + i).toBeLessThan(.5 * c.width); expect(Math.abs(now[1] - c.height / 2)).toBeLessThan(.5 * c.height); expect(Math.hypot(now[0] - was[0], now[1] - was[1]), 'no leap ' + i).toBeLessThan(.12 * c.height); was = now;
  }
  expect(seen).toEqual(e.mapSteps()); expect(seen[seen.length - 1]).toBe(3); expect(seen).toContain(2); r.draw(); expect(r.m.state()[0]).toBeTruthy();
  for (let i = 0; i < 400 && e.mapStep > 0; i++) { e.approach(.12); r.run(.5); } expect(e.mapStep).toBe(0); expect(2 * e.size(id) * c.height).toBeGreaterThan(.4 * c.height);
});
it('shows the stars near with their names, marks on first press, and asks before travelling on second press', () => {
  const r = begun('system:1719'), e = r.engine; Object.assign(r.session.renderer, { heldStars: () => starsRound(r) }); e.toStep(2); r.m.wake(); const all = e.starsAround(); expect(all.length).toBeGreaterThan(20); expect(all.every((s, i) => !i || s.far >= all[i - 1]!.far)).toBe(true); expect(all.slice(0, 12).every(s => s.name)).toBe(true);
  r.m.press('right'); expect(r.m.mapPick?.star).toBe(all[0]); r.draw();
  const at = e.project(all[3]!.at)!; r.m.point([at[0], at[1]]);
  expect(r.m.mapPick?.star?.star.seed).toBe(all[3]!.star.seed); expect(r.m.mapPick?.what).toBeTruthy(); expect(r.m.journey!.list).toBeNull(); expect(e.mapped).toBe(true);
  const { star } = r.m.mapPick!.star!;
  r.m.point([at[0], at[1]]); expect(r.m.journey!.list).toBeTruthy();
  r.press('journey-now'); expect(e.mapped).toBe(false); expect(e.trip).toBeNull(); expect(e.record?.spec.seed).toBe(star.seed);
});
