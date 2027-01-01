import { attachBodyLight, BodyLight } from './bodies';
import { BoundedMap } from '../../../../core/memory/cache';
import type { EmittingHome, LuminousSpace } from './radiance';
import { GalaxyMatters, type MatterQueue } from './matters';
import { GalaxyNebulae, sameNebulae } from './nebulae';
import { NO_NEBULAE } from '../nebulae/points';
import { pictureMode } from '../../picture/mode';
import { bandsKey, channelsOf, powerW, type Channels } from '../../picture/bands';
import type { LightOf } from '../../../../makers/shared/light/gives';
import { attemptAsync } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { GasLevels, Nebulae, NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../../universe/address/faces';
import { catalogueAddress } from '../../../../universe/catalogue/address';
import { touches } from '../../../../universe/address/place-key';
import { written } from '../../../../universe/time/clock';
import { existingWork, hasWorkers, work } from '../../../run/jobs/index';
import type { OpenWorld, WorldHost } from '../../level/open-world';
import type { Cell, WorldLevel } from '../../level/world';
import { webBandLuminosityW } from '../../web/spectrum';
import type { StarHome } from '../../star-life/level';
import { interstellarJobs, type GalaxyRegionsAsk, type GalaxyRegionsResult, type GalaxySpectrumResult } from './jobs';
import { keepSpectrum, spectrumHeld } from '../../../../makers/shared/light/adapters/sky/galactic-light';
import { galaxyRecordOf } from '../../../../makers/shared/light/resolve';
import { outlines, type Fronts } from './outlines';
import { layers } from './layers';

interface Pending extends PlaceAsked {
  face: 'nebulae' | 'gas-levels';
  used: boolean;
  lit: boolean;
  light?: Answer<LightOf>;
  stop?: () => void;
  answer?: Answer<GasLevels | Nebulae>;
  regions?: Answer<readonly NebulaNear[]>;
}

const MAX_KEPT_ENTRIES = 32;

export function interstellar(host: WorldHost, jobsOverride?: MatterQueue): OpenWorld {
  const pending = new BoundedMap<string, Pending>(MAX_KEPT_ENTRIES);
  const drawn = new Map<string, object>();
  const faults: string[] = [];
  let changed = false, seenIn: Answer<Channels> | undefined;
  const wakeAll = () => { changed = true; host.wake(); };
  const bodies = new BodyLight(host, wakeAll);
  const revisions = new Map<string, number>();
  const matters = new GalaxyMatters(host, wakeAll, address => revisions.get(address) ?? 0, jobsOverride);

  const nebulae = new GalaxyNebulae(host, wakeAll, jobsOverride);

  function forget(entry: Pending) {
    entry.stop?.();
    pending.delete(entry.address);
  }

  function clearAll() {
    for (const entry of pending.values()) entry.stop?.();
    pending.clear();
  }

  function watch(entry: Pending, face: { moved?(hear: (keys: readonly string[]) => void): () => void }) {
    const { address } = entry;
    if (pending.get(address) !== entry) return;
    const old = entry.stop, stop = face.moved?.(moved => {
      if (pending.get(address) !== entry || !touches(moved, address)) return;
      revisions.set(address, (revisions.get(address) ?? 0) + 1);
      forget(entry);
      wakeAll();
    });
    entry.stop = () => { old?.(); stop?.(); };
  }

  async function makeSpectrum({ address, moment }: Pending, queue: MatterQueue) {
    const ages = await host.take('ages');
    if (!ages.ok) return;
    const dated = await ages.value.of({ address, moment });
    const params = dated.ok && dated.value.galaxy?.record ? galaxyRecordOf(address, dated.value.galaxy.record).galaxyParams : undefined;
    if (!params || spectrumHeld(params)) return;
    keepSpectrum(params, (await queue.request<GalaxySpectrumResult>(interstellarJobs, 'spectrum', { address, params }, 'screen')).spectrum);
  }

  async function readLight(entry: Pending, queue?: MatterQueue) {
    const dated = async () => {
      const face = await host.take('light');
      if (!face.ok) return face;
      watch(entry, face.value);
      return face.value.of({ address: entry.address, moment: entry.moment });
    };
    const result = await attemptAsync(async () => (await Promise.all([dated(), queue && makeSpectrum(entry, queue)]))[0],
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'light', why: String(why) }));
    entry.light = result.ok ? result.value : result;
    // source: an arrival on the twin (1 January 2027), the light of all galaxies that came since the last picture was summed within one, .165 s
    const power = entry.light.ok && seenIn?.ok ? powerW(entry.light.value, seenIn.value) : undefined;
    if (power && !power.ok) entry.light = power;
  }

  async function readField(entry: Pending, queue?: MatterQueue) {
    const { address, moment } = entry;
    const face = await host.take(entry.face);
    if (!face.ok) { entry.answer = face; return; }
    watch(entry, face.value);
    if (queue && entry.lit) {
      const req: GalaxyRegionsAsk = {
        seed: host.seed, how: host.how, address, ticks: written(moment), revision: revisions.get(address) ?? 0,
      };
      const made = await queue.request<GalaxyRegionsResult>(interstellarJobs, 'regions', req, 'screen');
      entry.regions = made.result;
    } else entry.answer = await face.value.of({ address, moment });
  }

  async function load(entry: Pending) {
    const queue = jobsOverride ?? (hasWorkers() ? existingWork() ?? work() : undefined);
    const light = entry.lit && readLight(entry, queue).then(() => {
      if (queue && pending.get(entry.address) === entry) wakeAll();
    });
    const field = await attemptAsync(() => readField(entry, queue),
      (why): AnswerFault => ({ kind: 'not-loaded', face: entry.face, why: String(why) }));
    if (!field.ok) entry.answer = field;
    if (light) await light;
    if (pending.get(entry.address) === entry) wakeAll();
  }

  function prepare({ address, moment }: PlaceAsked, lit: boolean, face: Pending['face'], radiusPx?: number) {
    if (lit) matters.prepare(address, moment, radiusPx);
    let entry = pending.get(address);
    if (entry && (!sameNebulae(entry.moment, moment) || entry.lit !== lit || entry.face !== face)) {
      forget(entry);
      entry = undefined;
    }
    if (!entry) {
      entry = { address, moment, used: false, face, lit };
      pending.set(address, entry);
      heard(load(entry), 'Interstellar matter at ' + address);
    }
    return entry;
  }

  const tell = (fault: AnswerFault) => faults.push(JSON.stringify(fault));
  return {
    roots: ['interstellar'],
    prime(place) { prepare(place, true, 'nebulae'); },
    begin(request) {
      changed = false;
      const view = request.debug.system;
      const litNow = !!pictureMode(view);
      bodies.begin(litNow);
      drawn.clear();
      faults.length = 0;
      const anyVisible = litNow || view === 'interstellar/fronts' || view === 'interstellar/layers';
      if (!anyVisible) {
        clearAll();
        matters.clear();
        nebulae.clear();
        return;
      }
      for (const entry of [...pending.values()]) {
        const visible = entry.lit ? litNow : view === (entry.face === 'nebulae' ? 'interstellar/fronts' : 'interstellar/layers');
        if (!visible || !sameNebulae(entry.moment, request.time)) {
          forget(entry);
        }
        entry.used = false;
      }
    },
    get late() {
      const waiting = new Set([...matters.late, ...nebulae.late]);
      for (const { address, used, lit, light, answer, regions } of pending.values()) {
        if (!used) continue;
        if (lit && !light) waiting.add('galaxy dated light ' + address);
        if (lit && matters.held.peek(address)?.asked?.side && !matters.held.peek(address)?.parts.length) {
          waiting.add('galaxy coarse matter ' + address);
        }
        if (!answer && !regions) waiting.add(lit ? 'galaxy regions ' + address : address);
      }
      return [...waiting];
    },
    get faults() { return faults; },
    get held() { return { pending, drawn, matters: matters.held }; },
    news: () => changed,
    about: key => drawn.get(key),
    levels({ request }): Record<string, WorldLevel<Cell>> {
      const view = request.debug.system;
      const lit = !!pictureMode(view);
      const fronts = view === 'interstellar/fronts' || lit && request.debug.overlays?.some(({ marks }) => marks.levels?.includes('interstellar/fronts'));
      const bands = lit && request.pictureBands && channelsOf(request.pictureBands);
      if (bands) seenIn = bands;
      const bKey = lit && request.pictureBands ? bandsKey(request.pictureBands) : '';
      if (!lit && view !== 'interstellar/fronts' && view !== 'interstellar/layers') return {};
      const face = lit || view === 'interstellar/fronts' ? 'nebulae' : 'gas-levels';
      const level: WorldLevel<StarHome | Fronts | EmittingHome, StarHome> = {
        *here(home, eye) {
          const { address } = home;
          if (!catalogueAddress(address).ok) return;
          const radiusPx = home.radiusM * eye.focalPx / Math.max(home.distanceM, home.radiusM);
          const entry = prepare({ address, moment: eye.time }, lit, face, radiusPx);
          entry.used = true;
          const { answer, regions } = entry;
          if (answer && !answer.ok) tell(answer.error);
          if (regions && !regions.ok) tell(regions.error);
          const field = answer?.ok && 'children' in answer.value ? answer.value : undefined;
          if (lit) {
            if (!entry.light) return;
            if (!entry.light.ok) { tell(entry.light.error); return; }
            if (!bands) { tell({ kind: 'part-not-in-yet', what: 'picture bands' }); return; }
            if (!bands.ok) { tell(bands.error); return; }
            const power = powerW(entry.light.value, bands.value);
            if (!power.ok) { tell(power.error); return; }
            const light = { address, bands: bKey, watts: power.value, own: matters.ownShare(address, radiusPx, eye.passing), ...home.dot && { dotW: webBandLuminosityW(bands.value, home.dot.lightSun, home.dot.form, 0) }, regions: NO_NEBULAE, parts: [] };
            yield { ...home, field: regions?.ok ? { children: regions.value } : field, light };
          } else if (field) yield { address, field, frame: home.galaxy.frame, radiusM: home.radiusM, distanceM: home.distanceM };
          else if (answer?.ok) yield home;
        },
        size: ({ radiusM, distanceM }) => ({ radiusM, distanceM, errorM: 0 }),
        children: () => [],
        attached: item => fronts && 'field' in item ? ['interstellar/fronts'] : [],
        flat(home, eye, out) {
          if ('light' in home) {
            const space: LuminousSpace = out.spaces[out.space(home.galaxy.frame)]!;
            space.light = home.light;
            const { frames } = home.galaxy.stars?.tree ?? {};
            if (bands && bands.ok) {
              const parts = matters.held.peek(home.address)?.parts, embedded = parts?.reduce((sum, { mixture }) => sum + mixture.embedded, 0);
              const seen = home.field && nebulae.of(home, eye, home.field.children, revisions.get(home.address) ?? 0, bands.value, bKey, frames?.length === 1 ? frames[0] : undefined, parts?.[0]?.clumpedMsun, embedded);
              if (seen) home.light.regions = seen.points;
              home.light.nebulae = seen?.drawn;
              home.light.parts = matters.partsOf(home, eye, out, tell, seen?.spheres);
              home.light.shown = matters.shownOf(home.address, eye.passing);
              home.light.older = matters.olderOf(home, out);
              if (home.light.parts.length) nebulae.hold(home.address, out);
            }
            drawn.set(home.address, home.light);
            return;
          }
          if ('field' in home) return;
          const result = pending.get(home.address)?.answer;
          if (!result?.ok) return;
          const field = result.value;
          layers(home, eye, out, field, drawn, tell);
        },
      };
      if (lit) return { interstellar: bands && bands.ok ? attachBodyLight(level, bodies.collect(request, bands.value, tell)) : level,
        ...fronts && { 'interstellar/fronts': outlines(drawn) } };
      return { interstellar: level, 'interstellar/fronts': outlines(drawn) };
    },
  };
}
