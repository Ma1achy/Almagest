import { attemptAsync } from '../../../../core/result';
import { dot, type Vector3 } from '../../../../core/math/vec';
import { convertVector, type Frame } from '../../../../core/physics/frames/coordinates';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { radiance } from '../../../../core/physics/light/planck';
import { heard } from '../../../../core/workers/spawn';
import type { OpenWorld, WorldAsk, WorldHost } from '../../../../engine/render/level/open-world';
import { kelvinOf, sunsOver, sunWm2, type Sun } from '../../../../engine/render/level/suns';
import type { GroundBody } from '../../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../../engine/render/level/world';
import { steadyBlocks } from '../../../../engine/render/picture/steady-blocks';
import type { VolumeBlock } from '../../../../engine/render/picture/volume-store';
import { ballLooks, type BallLook, type RingedSpace } from '../../../../engine/render/volume/rings/gives';
import type { Sends } from '../../../../engine/simulate/light/visible-bands';
import { equatorM, equatorOverPole } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { inSlices } from '../../../../makers/cosmos/galaxy/slices';
import { phase, rate, type Moment } from '../../../../universe/time/clock';
import { CAST, RingBook, type Fine } from '../book';
import { EDGE, edgeTable } from '../shade';
import { rungOf, RUNGS } from '../table';
import { passes, type Passing } from '../../../../engine/run/level/passing';
import type { Seconds } from '../../../../core/units';
import { across, heights, nearest, orbitS, rungsFor } from '../view';
import { LAMPS_HELD, RUNGS_HELD, sheetRows, type NearRows, type Rungs } from './rows';

// source: ESTIMATE, under this the ring adds less than the light of a point
const LEAST_OUTER_PX = 2;
// source: OURS, stretches of the first sheet and of the others, all that their makers have where the eye can tell
const ACROSS = [8192, 1024] as const;
const FINE = 2048;
// source: ESTIMATE, a tenth of a degree of the star's height, for the tables are made for it
const SINE = 1 / 573;
// source: ESTIMATE, a planet without gas over it
const evenly: Sends = star => { const x = .3 * Math.max(star, 0); return [x, x, x]; };
const PLAIN_LIGHT: Vector3 = [1, 1, 1];
const PLAIN = { known: '', haze: 5e-4, sends: () => evenly } as const;
export const solidLook = (sphere: Pick<Sphere, 'radiusM' | 'land'>): BallLook => ({ ...PLAIN, inv: equatorOverPole(sphere) });

interface RingCell extends Cell { readonly body: GroundBody }
// source: ESTIMATE, the eye this near to the plane of the rings (a sine) has the light of both their faces made
const BOTH_FACES = .1;
interface Laid {
  readonly book: RingBook; readonly serial: number; readonly rungs: Map<string, VolumeBlock | 'coming'>; readonly shown: Map<string, readonly Rungs[]>;
  look: string; shone: boolean; shine?: VolumeBlock; back?: VolumeBlock;
  readonly fines: Map<string, { readonly key: string; readonly rows: NearRows; readonly made: Fine }>; fining: string; nearCome: number;
}
interface Held { come: number; now?: Laid; next?: Laid; key: string; making: string; readonly set: Map<number, { rung: number; each: number }> }
interface Given { readonly book: RingBook; readonly sheets: readonly { k: number; inner: number; outer: number; rungs: Rungs[]; near?: NearRows; common: VolumeBlock }[]; readonly whole: boolean; readonly shine?: VolumeBlock; readonly back?: VolumeBlock }

export function ringWorld(host: WorldHost): OpenWorld {
  const held = new Map<string, Held>(), steady = steadyBlocks(), late = new Set<string>(), faults = new Set<string>();
  let changed = false, serial = 0, passing: Passing | undefined, beforeS: Seconds | undefined, atS: Seconds | undefined, edge: VolumeBlock | undefined;
  const arrived = () => { changed = true; host.wake(); };
  const work = <T>(what: string, job: () => Promise<T>, done: (made: T) => void, always = () => {}, ahead = false) => {
    if (!ahead) late.add(what);
    heard(attemptAsync(job, cause => ({ kind: 'ring' as const, message: String(cause) })).then(made => {
      if (made.ok) done(made.value); else faults.add(what + ': ' + made.error.message);
      always();
      arrived();
    }), what);
  };

  function edgeBlock(): VolumeBlock {
    if (edge) return edge;
    const table = edgeTable(), data = new Float32Array(4 * EDGE);
    for (let i = 0; i < EDGE; i++) data.set([table[i]!, table[Math.min(i + 1, EDGE - 1)]!], 4 * i);
    return edge = { key: 'ring-edge', revision: 1, data };
  }

  function bookOf(address: string, sphere: Sphere, suns: readonly Sun[], bands: Bands): Held | undefined {
    const ring = sphere.ring!, sines = suns.slice(0, CAST).map(({ way }) => way[2]), kelvin = kelvinOf(suns);
    const key = JSON.stringify([ring, equatorM(sphere), bands, kelvin, sines.map(x => Math.round(x / SINE))]);
    let own = held.get(address);
    if (!own) held.set(address, own = { come: 0, key: '', making: '', set: new Map() });
    const mine = own, what = 'the rings of ' + address;
    if (mine.key !== key && !mine.making && !mine.next && sines.length) {
      mine.making = key;
      work(what, () => RingBook.make(ring, equatorM(sphere), { sines, bands, kelvin }, ACROSS), book => {
        mine.key = key;
        mine.next = { book, serial: ++serial, rungs: new Map(), shown: new Map(), look: '', shone: false, fines: new Map(), fining: '', nearCome: 0 };
      }, () => { mine.making = ''; });
    } else if (mine.making) late.add(what);
    return mine.now || mine.next ? mine : undefined;
  }

  function rungsOf(address: string, sets: Held['set'], own: Laid, sheet: number, sun: number, face: 0 | 1, low: number, high: number, ahead = false): Rungs | undefined {
    const { book } = own, at = 2 * sheet + sun, set = rungsFor(low, high, RUNGS_HELD, sets.get(at)), name = [own.serial, sheet, sun, face].join('/');
    sets.set(at, set);
    const wanted = Array.from({ length: RUNGS_HELD }, (_, j) => Math.min(set.rung + j * set.each, RUNGS - 1)), what = 'the light of the rings of ' + address;
    const blocks = wanted.map(rung => own.rungs.get(name + '/' + rung));
    wanted.forEach((rung, j) => {
      const key = name + '/' + rung;
      if (blocks[j] === 'coming' && !ahead) late.add(what);
      if (blocks[j]) return;
      own.rungs.set(key, 'coming');
      work(what, () => inSlices((function* () { yield; return book.look(sheet, sun, face, rung); })()), data => {
        own.rungs.set(key, { key: ['ring', address, key].join('/'), revision: 1, data });
      }, undefined, ahead);
    });
    const whole = blocks.every(block => block && block !== 'coming') ? { ...set, blocks: blocks as VolumeBlock[] } : undefined;
    if (whole) own.shown.set(name, [whole]);
    return whole ?? own.shown.get(name)?.[0] ?? own.shown.get([own.serial, sheet, sun, 1 - face].join('/'))?.[0];
  }

  function shineOf(address: string, own: Laid, look: BallLook, bands: Bands, kelvin: number, wideRad: number): void {
    const { book } = own, name = own.serial + '/' + look.known + '/' + look.inv;
    if (own.look === name) { if (!own.shine) late.add('the light between ' + address + ' and its planet'); return; }
    own.look = name;
    work('the light between ' + address + ' and its planet', () => book.between(look.inv, look.sends(bands, kelvin), wideRad), ([shine, back]) => {
      if (own.look !== name) return;
      own.shine = { key: ['ring', address, name, 'shine'].join('/'), revision: 1, data: shine };
      own.back = { key: ['ring', address, name, 'back'].join('/'), revision: 1, data: back };
    }, () => { own.shone = true; });
  }

  // source: e0d9805e3 kinds/ring/ring.ts `window`, finer rows of the first sheet about the place that the eye is near to
  function finer(address: string, own: Laid, lit: readonly Rungs[], faces: readonly (0 | 1)[], seen: ReturnType<typeof nearest>, low: number, high: number, ahead = false): NearRows | undefined {
    const { book } = own, { sheet: S, across: wide } = book.sheets[0]!, n = S.tau.length, who = own.serial + ' ' + faces.join();
    const fine = own.fines.get(who), fits = !!fine && !fine.made.lit.some(l => low < l.rung - 1.5 || high > l.rung + (l.held - 1) * l.each + 1.5);
    if (!ahead) {
      own.nearCome = fine ? passes(passing, own.nearCome, Number(fits), beforeS) : 0;
      if (fits && own.nearCome < 1 || !fits && own.nearCome > 0) late.add('the ringlets near the eye at ' + address);
    }
    if (fine && !fits && (ahead || !own.nearCome)) own.fines.delete(who);
    const rows = fine && { ...fine.rows, come: own.nearCome };
    if (!seen || n <= wide) return rows;
    const start = S.r0 - .5 * S.dr, span = (seen.to - seen.from) / S.dr, most = Math.log2(n / wide) - 1;
    let p = Math.min(Math.max(Math.floor(Math.log2(seen.width / S.dr)), 0), most);
    while (p < most && span > .85 * FINE * 2 ** p) p++;
    const long = FINE * 2 ** p, stride = long / 8, mid = span > .85 * long ? seen.best : .5 * (seen.from + seen.to);
    const first = Math.min(Math.max(Math.round(((mid - start) / S.dr - .5 * long) / stride) * stride, 0), n - long);
    const key = [who, first, long, ...lit.map(l => l.rung + '/' + l.each)].join(' '), what = 'the ringlets near the eye at ' + address;
    if (own.fining) { if (!ahead) late.add(what); }
    else if (fine?.key !== key) {
      own.fining = key;
      const asked = lit.map(({ rung, each, blocks }, sun) => ({ face: faces[sun]!, rung, each, held: blocks.length }));
      work(what, () => inSlices(book.finer(first, long, FINE, asked)), made => {
        const block = (name: string, data: Float32Array): VolumeBlock => ({ key: ['ring', address, key, name].join('/'), revision: 1, data });
        own.fines.set(who, { key, made, rows: { r0: made.r0, wide: made.wide, across: FINE, common: block('common', made.common),
          lit: made.looks.map((looks, sun) => ({ rung: asked[sun]!.rung, each: asked[sun]!.each, blocks: looks.map((data, j) => block(sun + '/' + j, data)) })) } });
      }, () => { own.fining = ''; }, ahead);
    }
    return rows;
  }

  function told(address: string, sphere: Sphere, suns: readonly Sun[], bands: Bands, view: NonNullable<GroundBody['view']>, stillRad: number, time: Moment, look: BallLook, hold: (block: VolumeBlock) => void): RingedSpace['rings'] {
    const held = bookOf(address, sphere, suns, bands);
    if (!held) return;
    const wideM = equatorM(sphere), [right, up, back] = view.axes, pole: Vector3 = [right[2], up[2], back[2]], eye = view.eye.map(x => 1e3 * x / wideM) as Vector3;
    const seen = { width: view.widthPx, height: view.heightPx, focal: view.focalPx }, [low, high] = heights(seen, pole), lit = suns.slice(0, LAMPS_HELD), faces = lit.map(({ way }) => eye[2] * way[2] > 0 ? 0 as const : 1 as const);
    const both = Math.abs(eye[2]) < BOTH_FACES * Math.hypot(...eye), kelvin = kelvinOf(suns);
    const given = (own: Laid): Given => {
      const { book } = own;
      let whole = true;
      const sheets = book.sheets.flatMap(({ sheet: S, across: wide }, k) => {
        const rungs = lit.map((_, sun) => rungsOf(address, held.set, own, k, sun, faces[sun]!, low, high));
        const across = both ? lit.map((_, sun) => rungsOf(address, held.set, own, k, sun, faces[sun] ? 0 : 1, low, high, true)) : [];
        for (const block of across.flatMap(r => r?.blocks ?? [])) hold(block);
        if (rungs.some(r => !r)) { whole = false; return []; }
        const outer = S.r0 + S.tau.length * S.dr, all = rungs as Rungs[];
        const at = k ? null : nearest(seen, pole, [dot(right, eye), dot(up, eye), dot(back, eye)], S.r0, outer, 2 * (outer - S.r0) / wide);
        const near = k ? undefined : finer(address, own, all, faces, at, rungOf(low), rungOf(high));
        if (!k && both && across.every(Boolean)) for (const block of blocksOf(finer(address, own, across as Rungs[], faces.map(face => face ? 0 : 1), at, rungOf(low), rungOf(high), true))) hold(block);
        return [{ k, inner: S.r0, outer, rungs: all, near, common: { key: ['ring', address, own.serial, 'common', k].join('/'), revision: 1, data: book.commons[k]! } }];
      });
      shineOf(address, own, look, bands, kelvin, suns[0]!.wideRad);
      return { book, sheets, whole: whole && own.shone && (!own.fining || own.fines.size > 0), shine: own.shine, back: own.back };
    };
    const next = held.next && given(held.next);
    if (!held.now && !next?.whole) return;
    const shown = next?.whole ? next : given(held.now!);
    if (next?.whole) {
      if (held.now) held.next!.nearCome = held.now.nearCome;
      Object.assign(held, { now: held.next, next: undefined });
    }
    held.come = passes(passing, held.come, 1, beforeS);
    if (held.come < 1) late.add('the rings of ' + address);
    const { book, sheets, shine, back: returned } = shown, { kind, par } = book.rings, turnRad = stillRad + (kind === 1 || kind === 3 ? 2 * Math.PI * phase(time, rate(orbitS(sphere, par[0]!))) : 0);
    const warm = [0, 1, 2].map(c => bands.channels[c]!.reduce((sum, [um, weight]) => sum + weight * radiance(sphere.ring!.kelvin, um, bands.z), 0));
    const lamps = lit.map(sun => ({ way: sun.way, wideRad: sun.wideRad, wm2: sunWm2(sun, bands, PLAIN_LIGHT) }));
    return { radiusM: wideM, sheets: sheets.map(({ k, inner, outer, rungs, near, common }) => {
      for (const block of [common, edgeBlock(), shine, returned, ...rungs.flatMap(r => r.blocks), ...blocksOf(near)]) if (block) hold(block);
      const { data, points, light } = sheetRows({ book, sheet: k, inv: look.inv, haze: look.haze, turnRad, lamps, common, edge: edgeBlock(), shine, back: returned, lit: rungs, near, come: held.come,
        glow: [0, 1, 2].map(c => warm[c]! * book.glow[k]![c]!) as Vector3 });
      return { address: address + '/' + k, innerRadii: inner, outerRadii: outer, rows: { ...steady(address + '/' + k + '/rows', data), points, light } };
    }) };
  }

  return {
    roots: ['ring'],
    begin(request) {
      ({ passing } = request);
      beforeS = atS;
      atS = passing?.nowS;
      changed = false;
      late.clear();
    },
    news: () => changed,
    get late() { return [...late]; },
    get faults() { return [...faults]; },
    levels({ request, bodies, systems }: WorldAsk): Record<string, WorldLevel<Cell>> {
      const bands = request.pictureBands;
      if (!bands) return {};
      const sheets: WorldLevel<RingCell, GroundBody> = {
        *here(body, eye) {
          const { ring, sphere, distanceM } = body;
          if (ring && sphere.ring && sphere.ring.outer * eye.focalPx >= LEAST_OUTER_PX * distanceM) yield { address: body.address + '/sheets', body };
        },
        size: ({ body: { sphere, distanceM } }) => ({ distanceM, radiusM: sphere.ring!.outer, errorM: 0 }),
        children: () => [],
        flat({ address, body: { own, view, system, sphere } }, eye, out) {
          const scene = systems?.get(system.id)?.scene ?? bodies;
          if (!own || !view || !scene) return;
          const space = out.spaces[out.space(own)]! as RingedSpace;
          space.rings = told(address, sphere, sunsOver(scene, system, own), bands, view, stillOf(sphere, system, own), eye.time,
            ballLooks.get(address.slice(0, -'/ring/sheets'.length)) ?? solidLook(sphere), block => { out.volumes.hold(block); });
        },
      };
      return { ring: sheets };
    },
  };
}

const blocksOf = (near?: NearRows): readonly VolumeBlock[] => near ? [near.common, ...near.lit.flatMap(r => r.blocks)] : [];

function stillOf(sphere: Sphere, system: Frame, own: Frame): number {
  const still = convertVector(across([...sphere.spin?.pole ?? [0, 0, 1]] as Vector3), system, own);
  return Math.atan2(still[1], still[0]);
}
