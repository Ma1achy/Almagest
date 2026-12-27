/** The interface of a phone as the painter draws it, with where a finger hits: raw dots for a sheet of drafts. OUT=folder, WAY=new or old. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { rig } from '../../tests/unit/interface/rig';

const OUT = process.env.OUT!, old = process.env.WAY === 'old'; mkdirSync(OUT, { recursive: true });
type R = ReturnType<typeof rig>;
/** Window in points, points of a dot, edges in points. */
const SIZES = [['up', 390, 844, 5 / 3, [0, 47, 0, 34]], ['own', 402, 660, 5 / 3, [0, 0, 0, 0]], ['low', 844, 390, 5 / 3, [47, 0, 47, 21]], ['pad', 820, 1180, 1.5, [0, 24, 0, 20]]] as const;
const sys = (r: R) => { r.engine.loadScene('system:1719'); r.run(20); };
const STATES: [string, (r: R) => void][] = [
  ['rest', r => r.m.rest()], ['orbit', r => { r.m.turn('orbit'); }], ['line', r => { r.m.turn('orbit'); r.m.ring = false; }],
  ['fly', r => { sys(r); r.m.turn('fly'); r.m.ring = false; }], ['light', r => { r.m.turn('light'); r.m.ring = false; }],
  ['edit', r => r.m.turn('make')], ['camera', r => { r.m.turn('camera'); r.m.ring = false; }], ['find', r => r.m.act('find')], ['settings', r => { r.m.act('settings'); }], ['video', r => { r.m.act('settings'); r.m.tab(0, 1); }],
  ['places', r => { r.m.act('places'); }], ['map', r => { sys(r); r.m.act('map'); r.run(20); r.m.wake(); r.m.ring = false; }], ['time', r => { sys(r); r.m.turn('time'); r.m.ring = false; }], ['look', r => { sys(r); r.m.turn('orbit'); r.m.act('look'); r.m.ring = false; }],
  ['keys', r => r.m.act('keys')],
  ['thumb', r => { sys(r); r.m.turn('fly'); r.m.ring = false; if (!old) (r.m as unknown as { stick: unknown }).stick = r.dots.h > 300 ? { x0: 52, y0: 390, x: 62, y: 362, reach: 37 } : { x0: 80, y0: 150, x: 92, y: 122, reach: 37 }; }],
  ['held', r => { r.m.turn('make'); if (!old) (r.m as unknown as { sliding: string }).sliding = 'meter-' + r.m.rows()[1]!.id; }],
  ['tall', r => { r.m.act('settings'); r.m.tab(0, 1); if (r.m.page) (r.m.page as { step?: number }).step = 1; }],
];
const only = process.env.ONLY?.split(' ');
for (const [size, w, h, each, [l, t, rr, b]] of SIZES) for (const [name, go] of STATES) {
  if (only && !only.includes(name) && !only.includes(size)) continue;
  const W = Math.ceil(w / each), H = Math.ceil(h / each), r = rig(W, H), c = r.session.camera; c.width = w * 2; c.height = h * 2;
  r.m.attach(r.engine); r.m.settings.first = false; r.m.wake(); r.m.hands.use('touch');
  if (!old) (r.m as unknown as { hold: unknown }).hold = { finger: Math.ceil(44 / each), inset: { l: Math.round(l / each), t: Math.round(t / each), r: Math.round(rr / each), b: Math.round(b / each) }, side: process.env.SIDE ?? 'right' };
  try { go(r); if (!old && process.env.STEP && r.m.page) (r.m.page as { step?: number }).step = 1; r.m.told = null; const laid = r.draw(); writeFileSync(`${OUT}/${size}-${name}.raw`, Buffer.from(r.dots.data.buffer)); writeFileSync(`${OUT}/${size}-${name}.json`, JSON.stringify({ W, H, each, zones: laid.zones.map(z => ({ id: z.id, x: z.x, y: z.y, w: z.w, h: z.h })), areas: laid.areas })); } catch (e) { console.log(size, name, String((e as Error).stack).split('\n').slice(0, 3).join(' | ')); }
}
