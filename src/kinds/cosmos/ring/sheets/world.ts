import { attemptAsync, unhandled } from '../../../../core/result';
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
import { equatorM, equatorOverPole } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { inSlices } from '../../../../makers/cosmos/galaxy/slices';
import { phase, rate, type Moment } from '../../../../universe/time/clock';
import { CAST, ringInput, type Fine } from '../book';
import { ringJobs, type RingPicture } from '../jobs';
import type { BookAsk } from '../jobs/plan';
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
const PLAIN_LIGHT: Vector3 = [1, 1, 1];
export const solidLook = (sphere: Pick<Sphere, 'radiusM' | 'land' | 'albedo' | 'planet'>): BallLook => ({ known: '', inv: equatorOverPole(sphere), haze: 5e-4,
  light: () => !sphere.planet?.giant && sphere.albedo !== undefined ? { kind: 'diffuse', albedo: sphere.albedo } : undefined });

interface RingCell extends Cell { readonly body: GroundBody }
// source: ESTIMATE, the eye this near to the plane of the rings (a sine) has the light of both their faces made
const BOTH_FACES = .1;
type ExchangeResult = Awaited<ReturnType<typeof ringJobs.jobs.exchange.run>>;
interface ExchangeMade { readonly name: string; readonly state: 'ready'; readonly shine: VolumeBlock; readonly back: VolumeBlock }
type Exchange = { readonly name: string; readonly state: 'waiting' | 'running' | 'refused' } | ExchangeMade;

interface Laid {
  readonly book: RingPicture; readonly serial: number; readonly ask: BookAsk; readonly sine: number; readonly rungs: Map<string, VolumeBlock | 'coming' | 'refused'>; readonly shown: Map<string, readonly Rungs[]>;
  exchange?: Exchange; exchanged?: ExchangeMade;
  readonly fines: Map<string, { readonly key: string; readonly rows: NearRows; readonly made: Fine }>; fining: string; fineRefused?: string; nearCome: number;
}
interface Held { now?: Laid; next?: Laid; key: string; making: string; refused?: string; readonly set: Map<number, { rung: number; each: number }> }
interface Given { readonly book: RingPicture; readonly sheets: readonly { k: number; inner: number; outer: number; rungs: Rungs[]; near?: NearRows; common: VolumeBlock }[]; readonly whole: boolean; readonly shine?: VolumeBlock; readonly back?: VolumeBlock }

export function ringWorld(host: WorldHost): OpenWorld {
  const held = new Map<string, Held>(), steady = steadyBlocks(), late = new Set<string>(), faults = new Set<string>();
  let changed = false, serial = 0, passing: Passing | undefined, beforeS: Seconds | undefined, atS: Seconds | undefined, edge: VolumeBlock | undefined;
  const arrived = () => { changed = true; host.wake(); };
  const work = <T>(what: string, job: () => Promise<T>, done: (made: T) => void, always: (ok: boolean) => void = () => {}, ahead = false) => {
    if (!ahead) late.add(what);
    heard(attemptAsync(job, cause => ({ kind: 'ring' as const, message: String(cause) })).then(made => {
      if (made.ok) done(made.value); else faults.add(what + ': ' + made.error.message);
      always(made.ok);
      arrived();
    }), what);
  };

  function make<T extends object, Ask>(name: string, job: { steps(ask: Ask): Generator<void, T> }, ask: Ask, ahead = false): Promise<T> {
    const jobs = host.jobs?.();
    return jobs ? jobs.request(ringJobs, name, ask, ahead ? 'finer' : 'screen') : inSlices(job.steps(ask));
  }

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
    if (!own) held.set(address, own = { key: '', making: '', set: new Map() });
    const mine = own, what = 'the rings of ' + address;
    if (mine.key !== key && mine.refused !== key && !mine.making && sines.length) {
      const input = ringInput(ring, equatorM(sphere), { sines, bands, kelvin }, ACROSS);
      const ask = { address, revision: JSON.stringify(input), input };
      mine.making = key;
      work(what, () => make('rings', ringJobs.jobs.rings, ask), book => {
        mine.key = key;
        mine.next = { book, ask, sine: sines[0]!, serial: ++serial, rungs: new Map(), shown: new Map(), fines: new Map(), fining: '', nearCome: 0 };
      }, ok => { mine.making = ''; if (!ok) mine.refused = key; });
    } else if (mine.making) late.add(what);
    return mine.now || mine.next ? mine : undefined;
  }

  function rungsOf(address: string, sets: Held['set'], own: Laid, sheet: number, sun: number, face: 0 | 1, low: number, high: number, ahead = false): Rungs | undefined {
    const at = 2 * sheet + sun, set = rungsFor(low, high, RUNGS_HELD, sets.get(at)), name = [own.serial, sheet, sun, face].join('/');
    sets.set(at, set);
    const wanted = Array.from({ length: RUNGS_HELD }, (_, j) => Math.min(set.rung + j * set.each, RUNGS - 1)), what = 'the light of the rings of ' + address;
    const blocks = wanted.map(rung => own.rungs.get(name + '/' + rung));
    wanted.forEach((rung, j) => {
      const key = name + '/' + rung;
      if (blocks[j] === 'coming' && !ahead) late.add(what);
      if (blocks[j]) return;
      own.rungs.set(key, 'coming');
      work(what, () => make('starlight', ringJobs.jobs.starlight, { ...own.ask, sheet, sun, face, rung }, ahead), data => {
        own.rungs.set(key, { key: ['ring', address, key].join('/'), revision: 1, data });
      }, ok => { if (!ok) own.rungs.set(key, 'refused'); }, ahead);
    });
    const whole = blocks.every(block => block && typeof block !== 'string') ? { ...set, blocks: blocks as VolumeBlock[] } : undefined;
    if (whole) own.shown.set(name, [whole]);
    return whole ?? own.shown.get(name)?.[0] ?? own.shown.get([own.serial, sheet, sun, 1 - face].join('/'))?.[0];
  }

  function shineOf(address: string, own: Laid, look: BallLook, bands: Bands, kelvin: number, wideRad: number, ready: boolean): void {
    const name = JSON.stringify([look.known, look.inv]), what = 'the light between ' + address + ' and its planet';
    if (own.exchange?.name !== name) own.exchange = { name, state: 'waiting' };
    if (!ready) return;
    switch (own.exchange.state) {
      case 'ready': case 'refused': return;
      case 'running': late.add(what); return;
      case 'waiting': break;
      default: unhandled(own.exchange);
    }
    const light = look.light(bands, kelvin);
    if (!light && look.fault) {
      faults.add(what + ': ' + look.fault.message);
      own.exchange = { name, state: 'refused' };
      return;
    }
    if (!light) { late.add(what); return; }
    const running: Exchange = { name, state: 'running' };
    own.exchange = running;
    const ask = { ...own.ask, look: name, inv: look.inv, light, wideRad, sine: own.sine };
    const jobs = host.jobs?.();
    work(what, () => jobs ? jobs.request<ExchangeResult>(ringJobs, 'exchange', ask, 'finer') : ringJobs.jobs.exchange.run(ask), answer => {
      if (own.exchange !== running) return;
      if (!answer.ok) {
        faults.add(what + ': ' + answer.error.message);
        own.exchange = { name, state: 'refused' };
        return;
      }
      const [shine, back] = answer.value;
      const key = ['ring', address, own.serial, name].join('/');
      own.exchange = { name, state: 'ready', shine: { key: key + '/shine', revision: 1, data: shine },
        back: { key: key + '/back', revision: 1, data: back } };
    }, ok => { if (!ok && own.exchange === running) own.exchange = { name, state: 'refused' }; });
  }

  // source: e0d9805e3 kinds/ring/ring.ts `window`, finer rows of the first sheet about the place that the eye is near to
  function finer(address: string, own: Laid, lit: readonly Rungs[], faces: readonly (0 | 1)[], seen: ReturnType<typeof nearest>, low: number, high: number, ahead = false): NearRows | undefined {
    const { r0, dr, across: wide, count: n } = own.book.sheets[0]!, who = own.serial + ' ' + faces.join();
    const fine = own.fines.get(who), fits = !!fine && !fine.made.lit.some(l => low < l.rung - 1.5 || high > l.rung + (l.held - 1) * l.each + 1.5);
    if (!ahead) {
      own.nearCome = fine ? passes(passing, own.nearCome, Number(fits), beforeS) : 0;
      if (fits && own.nearCome < 1 || !fits && own.nearCome > 0) late.add('the ringlets near the eye at ' + address);
    }
    if (fine && !fits && (ahead || !own.nearCome)) own.fines.delete(who);
    const rows = fine && { ...fine.rows, come: own.nearCome };
    if (!seen || n <= wide) return rows;
    const start = r0 - .5 * dr, span = (seen.to - seen.from) / dr, most = Math.log2(n / wide) - 1;
    let p = Math.min(Math.max(Math.floor(Math.log2(seen.width / dr)), 0), most);
    while (p < most && span > .85 * FINE * 2 ** p) p++;
    const long = FINE * 2 ** p, stride = long / 8, mid = span > .85 * long ? seen.best : .5 * (seen.from + seen.to);
    const first = Math.min(Math.max(Math.round(((mid - start) / dr - .5 * long) / stride) * stride, 0), n - long);
    const key = [who, first, long, ...lit.map(l => l.rung + '/' + l.each)].join(' '), what = 'the ringlets near the eye at ' + address;
    if (own.fining) { if (!ahead) late.add(what); }
    else if (fine?.key !== key && own.fineRefused !== key) {
      own.fining = key;
      const asked = lit.map(({ rung, each, blocks }, sun) => ({ face: faces[sun]!, rung, each, held: blocks.length }));
      work(what, () => make('ringlets', ringJobs.jobs.ringlets, { ...own.ask, first, long, across: FINE, lit: asked }, true), made => {
        const block = (name: string, data: Float32Array): VolumeBlock => ({ key: ['ring', address, key, name].join('/'), revision: 1, data });
        own.fines.set(who, { key, made, rows: { r0: made.r0, wide: made.wide, across: FINE, common: block('common', made.common),
          lit: made.looks.map((looks, sun) => ({ rung: asked[sun]!.rung, each: asked[sun]!.each, blocks: looks.map((data, j) => block(sun + '/' + j, data)) })) } });
      }, ok => { own.fining = ''; if (!ok) own.fineRefused = key; }, ahead);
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
      const sheets = book.sheets.flatMap(({ r0, dr, count, across: wide }, k) => {
        const rungs = lit.map((_, sun) => rungsOf(address, held.set, own, k, sun, faces[sun]!, low, high));
        const across = both ? lit.map((_, sun) => rungsOf(address, held.set, own, k, sun, faces[sun] ? 0 : 1, low, high, true)) : [];
        for (const block of across.flatMap(r => r?.blocks ?? [])) hold(block);
        if (rungs.some(r => !r)) { whole = false; return []; }
        const outer = r0 + count * dr, all = rungs as Rungs[];
        const at = k ? null : nearest(seen, pole, [dot(right, eye), dot(up, eye), dot(back, eye)], r0, outer, 2 * (outer - r0) / wide);
        const near = k ? undefined : finer(address, own, all, faces, at, rungOf(low), rungOf(high));
        if (!k && both && across.every(Boolean)) for (const block of blocksOf(finer(address, own, across as Rungs[], faces.map(face => face ? 0 : 1), at, rungOf(low), rungOf(high), true))) hold(block);
        return [{ k, inner: r0, outer, rungs: all, near, common: { key: ['ring', address, own.serial, 'common', k].join('/'), revision: 1, data: book.commons[k]! } }];
      });
      shineOf(address, own, look, bands, kelvin, suns[0]!.wideRad, whole);
      if (own.exchange?.state === 'ready') own.exchanged = own.exchange;
      const exchanged = own.exchanged?.name === own.exchange?.name ? own.exchanged : undefined;
      return { book, sheets, whole, shine: exchanged?.shine, back: exchanged?.back };
    };
    if (held.next && held.now?.exchanged) held.next.exchanged ??= held.now.exchanged;
    const next = held.next && given(held.next);
    if (!held.now && !next?.whole) return;
    const shown = next?.whole ? next : given(held.now!);
    if (next?.whole) {
      if (held.now) held.next!.nearCome = held.now.nearCome;
      Object.assign(held, { now: held.next, next: undefined });
    }
    const { book, sheets, shine, back: returned } = shown, { kind, par } = book.rings, turnRad = stillRad + (kind === 1 || kind === 3 ? 2 * Math.PI * phase(time, rate(orbitS(sphere, par[0]!))) : 0);
    const warm = [0, 1, 2].map(c => bands.channels[c]!.reduce((sum, [um, weight]) => sum + weight * radiance(sphere.ring!.kelvin, um, bands.z), 0));
    const lamps = lit.map(sun => ({ way: sun.way, wideRad: sun.wideRad, wm2: sunWm2(sun, bands, PLAIN_LIGHT) }));
    return { radiusM: wideM, sheets: sheets.map(({ k, inner, outer, rungs, near, common }) => {
      for (const block of [common, edgeBlock(), shine, returned, ...rungs.flatMap(r => r.blocks), ...blocksOf(near)]) if (block) hold(block);
      const { data, points, light } = sheetRows({ book, sheet: k, inv: look.inv, haze: look.haze, turnRad, lamps, common, edge: edgeBlock(), shine, back: returned, lit: rungs, near,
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
