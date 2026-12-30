import { attachBodyLight, BodyLight } from './bodies';
import { scale } from '../../../../core/math/vec';
import { convert } from '../../../../core/physics/frames/coordinates';
import { NebulaMaps } from '../nebulae/maps';
import { BoundedMap } from '../../../../core/memory/cache';
import { TREE_ROOM } from '../tree/budget';
import { emittingCells, type EmittingHome, type GalaxyLight, type LuminousSpace } from './radiance';
import { pictureMode } from '../../picture/mode';
import { channelsOf, powerW } from '../../picture/bands';
import type { LightOf } from '../../../../makers/shared/light/gives';
import { attemptAsync } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { GasLevels, Nebulae } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../../universe/address/faces';
import { touches } from '../../../../universe/address/place-key';
import type { OpenWorld, WorldHost } from '../../level/open-world';
import type { Cell, WorldLevel } from '../../level/world';
import type { StarHome } from '../../star-life/level';
import { outlines, type Fronts } from './outlines';
import { layers } from './layers';

interface Pending extends PlaceAsked {
  face: 'nebulae' | 'gas-levels';
  used: boolean;
  lit: boolean;
  light?: LightOf;
  shapes?: NebulaMaps;
  stop?: () => void;
  answer?: Answer<GasLevels | Nebulae>;
}

export function interstellar(host: WorldHost): OpenWorld {
  const pending = new Map<string, Pending>(), drawn = new Map<string, object>();
  const faults: string[] = [];
  let changed = false;
  const bodies = new BodyLight(host, () => { changed = true; host.wake(); });
  function forget(entry: Pending) {
    entry.stop?.();
    pending.delete(entry.address);
  }
  async function read(entry: Pending): Promise<Answer<GasLevels | Nebulae>> {
    const face = await host.take(entry.face);
    if (!face.ok) return face;
    const { address, moment } = entry;
    const changedAt = (moved: readonly string[]) => {
      if (pending.get(address) === entry && touches(moved, address)) {
        forget(entry);
        changed = true;
        host.wake();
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
    }
    const opened = await face.value.of({ address, moment });
    if (!entry.lit || !opened.ok || !('children' in opened.value)) return opened;
    const field = opened.value;
    const cache = new BoundedMap<string, ReturnType<GasLevels['gas']>>(TREE_ROOM.nodes);
    return { ok: true, value: { ...field, gas(atPc, widthPc) {
      return cache.getOrMake(atPc.join('/') + '/' + widthPc, () => field.gas(atPc, widthPc));
    } } };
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
      bodies.begin(request, !!pictureMode(request.debug.system));
      drawn.clear();
      faults.length = 0;
      for (const entry of pending.values()) {
        const visible = entry.lit ? pictureMode(request.debug.system) : request.debug.system ===
          (entry.face === 'nebulae' ? 'interstellar/fronts' : 'interstellar/layers');
        if (!entry.used || request.time !== entry.moment || !visible) forget(entry);
        entry.used = false;
      }
    },
    get late() { return [...pending.values()].filter(entry => entry.used).flatMap(entry => entry.answer ? entry.shapes?.late ?? [] : [entry.address]); },
    get faults() { return faults; },
    get held() { return { pending, drawn }; },
    news: () => changed,
    about: key => drawn.get(key),
    levels({ request }): Record<string, WorldLevel<Cell>> {
      const view = request.debug.system;
      const lit = !!pictureMode(view);
      const bands = lit && request.pictureBands && channelsOf(request.pictureBands);
      if (!lit && view !== 'interstellar/fronts' && view !== 'interstellar/layers') return {};
      const face = lit || view === 'interstellar/fronts' ? 'nebulae' : 'gas-levels';
      const level: WorldLevel<StarHome | Fronts | EmittingHome, StarHome> = {
        *here(home, eye) {
          const { address } = home;
          let entry = pending.get(address);
          if (!entry) {
            entry = { address, moment: eye.time, used: true, face, lit };
            pending.set(address, entry);
            heard(load(entry), 'Interstellar matter at ' + address);
          }
          entry.used = true;
          if (entry.answer?.ok) {
            const field = entry.answer.value;
            if (lit && entry.light && 'children' in field) {
              if (!bands) { tell({ kind: 'part-not-in-yet', what: 'picture bands' }); return; }
              if (!bands.ok) { tell(bands.error); return; }
              const power = powerW(entry.light, bands.value);
              if (!power.ok) { tell(power.error); return; }
              const light: GalaxyLight = { address, watts: power.value, cells: [], regions: field.children.filter(child => child.hAlphaErgPerS && child.radiusPc > 0) };
              const shapes = entry.shapes ??= new NebulaMaps(() => { changed = true; host.wake(); });
              shapes.choose(light.regions, scale(convert(eye.at, home.galaxy.frame).offset, home.galaxy.frame.unitPc), eye.focalPx);
              light.shapes = shapes;
              yield { ...home, field, light };
            } else if ('children' in field) yield { address, field, frame: home.galaxy.frame, radiusM: home.radiusM, distanceM: home.distanceM };
            else yield home;
          } else if (entry.answer) tell(entry.answer.error);
        },
        size: ({ radiusM, distanceM }) => ({ radiusM, distanceM, errorM: 0 }),
        children: () => [],
        attached: item => 'light' in item ? ['interstellar/cells'] : 'field' in item ? ['interstellar/fronts'] : [],
        flat(home, eye, out) {
          if ('light' in home) {
            const space: LuminousSpace = out.spaces[out.space(home.galaxy.frame)]!;
            space.light = home.light;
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
      if (lit) return { interstellar: bands && bands.ok ? attachBodyLight(level, bodies.collect(request, bands.value, tell)) : level, 'interstellar/cells': emittingCells(tell) };
      return { interstellar: level, 'interstellar/fronts': outlines(drawn) };
    },
  };
}
