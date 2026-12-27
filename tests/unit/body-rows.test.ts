// The records of the body trace as TypeScript writes them (engine/table.ts) and as the shaders' structs lie: every number in its place.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import type { Table, TableShape } from '../../src/engine/table';
import { AirRows } from '../../src/engine/body/air';
import { BallRows, SourceRows } from '../../src/engine/body/ball-rows';
import { BentRows, HoleRows, HoleViewRows } from '../../src/kinds/black-hole/layer';
import { listOf } from '../../src/kinds/planet/land/relief';
import { HeadRows, LandBodyRows, LandsRows, SoilRows } from '../../src/kinds/planet/land/store';
import { LivingRows } from '../../src/kinds/planet/living/living';
import { WORLDS } from '../../src/kinds/planet/living/record';
import { ViewRows } from '../../src/engine/body/pass';
import { RingRows, RingsRows, TiltRows } from '../../src/kinds/ring/ring';
import { FlareRows, StarRows } from '../../src/kinds/star/star';

const read = (f: string) => readFileSync(new URL(`../../src/${f}.wgsl`, import.meta.url), 'utf8');
/** Structs of a file, with the constants that size them; where each member begins, in floats. */
function structs(...files: string[]) {
  const text = files.map(read).join('\n').replace(/\/\/.*$/gm, ''), consts = [...text.matchAll(/^const \w+(?:: \w+)? = [\d.]+u?;/gm)].map(m => m[0]).join('\n');
  const all = [...text.matchAll(/^struct \w+ \{[^}]*\}/gm)].map(m => m[0]).join('\n');
  return new Map(new WgslReflect(`${consts}\n${all}`).structs.map((s: { name: string; size: number; members: { name: string; offset: number; size: number }[] }) => [s.name, s]));
}
/** `where`: member of the struct = row, or row.number, of the table. Every member that is not padding must be named. */
function lies<S extends TableShape>(s: { name: string; size: number; members: { name: string; offset: number }[] }, t: Table<S>, where: Record<string, string>, open = '') {
  for (const m of s.members) {
    if (/^_?pad\d?$/.test(m.name)) continue;
    const to = m.name === open ? null : where[m.name];
    if (to === null) { expect(m.offset, `${s.name}.${m.name}`).toBe(16 * t.rows); continue; }
    expect(to, `${s.name}.${m.name} has no place`).toBeDefined();
    const [row, number] = to!.split('.') as [never, never];
    expect(m.offset / 4, `${s.name}.${m.name}`).toBe(t.float(row, number));
  }
  if (!open) expect(s.size, `size of ${s.name}`).toBe(16 * t.rows);
}

it('spheres, suns and the picture', () => {
  const s = structs('engine/body/shaders/light', 'engine/body/shaders/trace');
  lies(s.get('Ball')!, BallRows, { dir: 'dir', dist: 'dir.dist', sin_a: 'disc.sin', cos_a: 'disc.cos', radius: 'disc.radius', power: 'disc.power', at: 'plane', ahead: 'plane.ahead', id: 'plane.id',
    glow: 'glow', star: 'glow.star', albedo: 'albedo', land: 'albedo.land', pole: 'pole', warm: 'pole.warm', noon: 'noon', side: 'side' });
  lies(s.get('Source')!, SourceRows, { flux: 'flux', body: 'flux.ball', limb: 'limb', strips: 'limb.strips' });
  lies(s.get('View')!, ViewRows, { size: 'size', focal: 'size.focal', omega: 'size.omega', balls: 'count', sources: 'count.sources', sun: 'count.sun', giant: 'count.giant', towns: 'first', birth: 'first.birth', things: 'first.things', aurora: 'first.aurora', remnants: 'more.remnants', tile_flags: 'more.tile_flags', live_row: 'more.live_row', live_sky: 'more.live_sky' });
});
it('air', () => lies(structs('engine/body/shaders/air').get('AirData')!, AirRows, { body: 'head', top: 'head.top', scale: 'head.scale', low: 'head.low', gas: 'gas', dust: 'dust', scatter: 'scatter', taken: 'taken', ground: 'ground', phase: 'phase', depth: 'depth', later: 'later', sky: 'sky', mist: 'mist', mists: 'mists', lamps: 'lamps', water: 'water' }, 'store'));
it('rings and stars', () => {
  const r = structs('kinds/ring/shaders/ring'), s = structs('kinds/star/shaders/star');
  lies(r.get('Ring')!, RingRows, { pole: 'pole', ball: 'pole.ball', east: 'east', kind: 'east.kind', r0: 'size', wide: 'size.wide', across: 'size.across', thick: 'size.thick', part: 'part', law: 'law', dust: 'dust', haze: 'dust.haze', glow: 'glow', age: 'glow.age',
    means: 'texels', edge: 'texels.edge', shine: 'texels.shine', gap: 'texels.gap', looks: 'first', near: 'near', near_at: 'nearAt', near_looks: 'nearFirst' });
  lies(r.get('Rings')!, RingsRows, { count: 'head', first: 'head.first', tilted: 'head.tilted', firstSun: 'head.firstSun', list: 'list', tilts: 'tilts' });
  lies(r.get('Tilt')!, TiltRows, { pole: 'pole', ball: 'pole.ball', east: 'east', seed: 'east.seed', a0: 'size', da: 'size.da', rows: 'size.rows', first: 'size.first', way: 'way', spin: 'way.spin', inv: 'way.inv' });
  lies(s.get('StarFlare')!, FlareRows, { at: 'at', along: 'along' });
  lies(s.get('Star')!, StarRows, { x: 'x', y: 'y', z: 'z', grain: 'grain', boil: 'grain.boil', quiet: 'grain.quiet', seed: 'grain.seed', clock: 'clock', dark: 'dark', hot: 'hot', spot: 'spot', flare: 'flare', heat: 'heat' });
});
it('ground', () => {
  const s = structs('kinds/planet/land/shaders/land');
  lies(s.get('Soil')!, SoilRows, { sent: 'sent', inertia: 'sent.inertia', takes: 'takes' });
  lies(s.get('LandBody')!, LandBodyRows, { axes: 'axes', pole: 'pole', radius: 'pole.radius', noon: 'noon', top: 'noon.top', bottom: 'measure', pixel: 'measure.pixel', levels: 'measure.levels', shade: 'measure.shade',
    under: 'under', above: 'under.above', texel: 'texel', surge: 'texel.surge', width: 'texel.width', hot: 'texel.hot', watts: 'watts', on: 'on', cells: 'cells', soils: 'soils', heat: 'heat', glow: 'glow' });
  lies(s.get('Lands')!, LandsRows, { now: 'head', mask: 'head.mask', paint: 'paint' }, 'bodies');
  lies(s.get('Head')!, HeadRows, { mid: 'page', names: 'page.names', high: 'page.high', steep: 'page.steep', rest: 'rest', name: 'name', i: 'name.i', j: 'name.j', since: 'name.since' });
});
it('a living planet, and its soils by name', () => {
  lies(structs('kinds/planet/living/shaders/world').get('Living')!, LivingRows, { body: 'head', kind: 'head.giant', clouds: 'head.clouds', waves: 'head.waves',
    ...Object.fromEntries(['axes', 'soak', 'murk', 'veil', 'spent', 'wind', 'seconds', 'band', 'pale', 'dark', 'red', 'gusts', 'eye', 'east', 'north', 'sand', 'gas', 'deep', 'turquoise', 'floe', 'was', 'moved', 'over', 'rims'].map(x => [x, x])), place_x: 'placeX', place_y: 'placeY' }, 'tabs');
  const world = read('kinds/planet/living/shaders/world'), rows = listOf({ planet: WORLDS.wet });
  for (const [name, soil] of [['SANDSTONE', 'sandstone'], ['STAINED', 'stained soil'], ['LEAVES', 'leaves'], ['SNOW', 'snow']] as const) expect(world, name).toContain(`const SOIL_${name} = ${rows.indexOf(soil)}u;`);
});
it('a hole', () => {
  lies(structs('kinds/black-hole/shaders/look').get('Hole')!, HoleRows, { unit: 'unit', ball: 'unit.ball', corner: 'place', texel: 'place.texel', km: 'place.km', used: 'used', ready: 'used.ready' });
  lies(structs('engine/light/lens/shaders/sky').get('Bent')!, BentRows, { x: 'x', k: 'x.k', y: 'y', z: 'z' });
  lies(structs('kinds/black-hole/shaders/bent-host').get('View')!, HoleViewRows, { eye: 'eye', w: 'eye.width', right: 'right', h: 'right.height', up: 'up', pixel: 'up.pixel', fwd: 'fwd', reach: 'fwd.reach', step: 'step', depth: 'step.depth', row: 'step.row', first: 'step.first',
    unit: 'unit', rays: 'unit.rays', frame: 'frame', finest: 'frame.finest', aside: 'frame.x' });
});
