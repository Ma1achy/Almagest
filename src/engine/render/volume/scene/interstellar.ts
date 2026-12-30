import { attachBodyLight, BodyLight } from './bodies';
import { BoundedMap } from '../../../../core/memory/cache';
import type { EmittingHome, LuminousSpace } from './radiance';
import { GalaxyMatters, type MatterQueue } from './matters';
import { GalaxyNebulae } from './nebulae';
import { NO_NEBULAE } from '../nebulae/points';
import { pictureMode } from '../../picture/mode';
import { channelsOf, powerW, type Channels } from '../../picture/bands';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { LightOf } from '../../../../makers/shared/light/gives';
import { attemptAsync, succeeded } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { GasLevels, Nebulae, NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../../universe/address/faces';
import { touches } from '../../../../universe/address/place-key';
import { written } from '../../../../universe/time/clock';
import { existingWork, hasWorkers, work } from '../../../run/jobs/index';
import type { OpenWorld, WorldHost } from '../../level/open-world';
import type { Cell, WorldLevel } from '../../level/world';
import type { StarHome } from '../../star-life/level';
import { interstellarJobs, type GalaxyRegionsAsk, type GalaxyRegionsResult } from './jobs';
import { outlines, type Fronts } from './outlines';
import { layers } from './layers';

interface Pending extends PlaceAsked {
  face: 'nebulae' | 'gas-levels';
  used: boolean;
  lit: boolean;
  light?: LightOf;
  stop?: () => void;
  answer?: Answer<GasLevels | Nebulae>;
  regions?: Answer<readonly NebulaNear[]>;
  wattsByBands: Map<string, Answer<Vec3>>;
  wattsLoading: Set<string>;
}

const MAX_KEPT_ENTRIES = 32;

function bandsKey(bands: Bands): string {
  return JSON.stringify([bands.z, bands.channels, bands.widths ?? null, bands.filters?.map(({ id }) => id) ?? null]);
}

export function interstellar(host: WorldHost, jobsOverride?: MatterQueue): OpenWorld {
  const pending = new BoundedMap<string, Pending>(MAX_KEPT_ENTRIES);
  const drawn = new Map<string, object>();
  const faults: string[] = [];
  let changed = false;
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

  async function read(entry: Pending): Promise<Answer<GasLevels | Nebulae>> {
    const face = await host.take(entry.face);
    if (!face.ok) return face;
    const { address, moment } = entry;
    const changedAt = (moved: readonly string[]) => {
      if (touches(moved, address)) {
        revisions.set(address, (revisions.get(address) ?? 0) + 1);
        if (pending.get(address) === entry) {
          forget(entry);
          changed = true;
          host.wake();
        }
      }
    };
    if (pending.get(address) === entry) entry.stop = face.value.moved?.(changedAt);
    if (entry.lit) {
      const light = await host.take('light');
      if (!light.ok) return light;
      if (pending.get(address) === entry) {
        const old = entry.stop, stop = light.value.moved?.(changedAt);
        entry.stop = () => { old?.(); stop?.(); };
      }
      const dated = await light.value.of({ address, moment });
      if (!dated.ok) return dated;
      entry.light = dated.value;
      const queue = jobsOverride ?? (hasWorkers() ? (existingWork() ?? work()) : undefined);
      if (queue) {
        const req: GalaxyRegionsAsk = {
          seed: host.seed,
          how: host.how,
          address,
          ticks: written(moment),
          revision: revisions.get(address) ?? 0,
        };
        const made = await attemptAsync(
          () => queue.request<GalaxyRegionsResult>(interstellarJobs, 'regions', req, 'screen'),
          (why): AnswerFault => ({ kind: 'not-loaded', face: 'nebulae', why: String(why) }),
        );
        if (pending.get(address) !== entry) return succeeded({ children: [], gas: () => ({ ok: false, error: { kind: 'part-not-in-yet', what: 'cancelled' } }), near: () => [] });
        entry.regions = made.ok ? made.value.result : made;
        const list = entry.regions.ok ? entry.regions.value : [];
        return succeeded({
          children: list,
          near: () => [],
          gas: () => ({ ok: false, error: { kind: 'part-not-in-yet', what: 'worker cell store' } }),
        });
      }
    }
    return face.value.of({ address, moment });
  }

  function ensureWatts(entry: Pending, bands: Channels, key: string): Answer<Vec3> | undefined {
    const cached = entry.wattsByBands.get(key);
    if (cached) return cached;
    if (!entry.light) return undefined;
    if (entry.wattsLoading.has(key)) return undefined;
    const asyncMode = !!jobsOverride || hasWorkers() || typeof Worker !== 'undefined';
    if (!asyncMode) {
      const value = powerW(entry.light, bands);
      entry.wattsByBands.set(key, value);
      return value;
    }
    entry.wattsLoading.add(key);
    const light = entry.light;
    heard(
      Promise.resolve().then(() => {
        if (pending.get(entry.address) !== entry) return;
        const value = powerW(light, bands);
        entry.wattsByBands.set(key, value);
        entry.wattsLoading.delete(key);
        changed = true;
        host.wake();
      }),
      'Galaxy band power at ' + entry.address,
    );
    return undefined;
  }

  async function load(entry: Pending) {
    const result = await attemptAsync(() => read(entry),
      (why): AnswerFault => ({ kind: 'not-loaded', face: entry.face, why: String(why) }));
    if (pending.get(entry.address) !== entry) return;
    entry.answer = result.ok ? result.value : result;
    changed = true;
    host.wake();
  }

  const tell = (fault: AnswerFault) => faults.push(JSON.stringify(fault));
  return {
    roots: ['interstellar'],
    begin(request) {
      changed = false;
      const view = request.debug.system;
      const litNow = !!pictureMode(view);
      bodies.begin(request, litNow);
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
        if (!visible || request.time !== entry.moment) {
          forget(entry);
        }
        entry.used = false;
      }
    },
    get late() {
      const waitingEntries = [...pending.values()]
        .filter(entry => entry.used && (!entry.answer || entry.wattsLoading.size > 0))
        .map(entry => entry.address);
      return [...new Set([...waitingEntries, ...matters.late, ...nebulae.late])];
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
      const bKey = lit && request.pictureBands ? bandsKey(request.pictureBands) : '';
      if (!lit && view !== 'interstellar/fronts' && view !== 'interstellar/layers') return {};
      const face = lit || view === 'interstellar/fronts' ? 'nebulae' : 'gas-levels';
      const level: WorldLevel<StarHome | Fronts | EmittingHome, StarHome> = {
        *here(home, eye) {
          const { address } = home;
          let entry = pending.get(address);
          if (!entry) {
            entry = {
              address,
              moment: eye.time,
              used: true,
              face,
              lit,
              wattsByBands: new Map(),
              wattsLoading: new Set(),
            };
            pending.set(address, entry);
            heard(load(entry), 'Interstellar matter at ' + address);
          }
          entry.used = true;
          if (entry.answer?.ok) {
            const field = entry.answer.value;
            if (lit && entry.light && 'children' in field) {
              if (!bands) { tell({ kind: 'part-not-in-yet', what: 'picture bands' }); return; }
              if (!bands.ok) { tell(bands.error); return; }
              const power = ensureWatts(entry, bands.value, bKey);
              if (!power) return;
              if (!power.ok) { tell(power.error); return; }
              const light = { address, watts: power.value, regions: NO_NEBULAE, parts: [] };
              yield { ...home, field, light };
            } else if ('children' in field) yield { address, field, frame: home.galaxy.frame, radiusM: home.radiusM, distanceM: home.distanceM };
            else yield home;
          } else if (entry.answer) tell(entry.answer.error);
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
              const seen = nebulae.of(home, eye, home.field?.children ?? [], revisions.get(home.address) ?? 0, bands.value, bKey, frames?.length === 1 ? frames[0] : undefined);
              home.light.regions = seen.points;
              home.light.nebulae = seen.drawn;
              home.light.parts = matters.partsOf(home, eye, out, tell, seen.spheres);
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
