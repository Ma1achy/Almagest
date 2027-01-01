import { existingWork } from '../../engine/run/jobs/index';
import { attempt } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { BareRequest } from '../../engine/render/frame/choice';
import type { FlatScene, FlatSpace } from '../../engine/render/debug-picture/scene';
import type { OpenWorld, WorldAsk, WorldHost } from '../../engine/render/level/open-world';
import { pictureMode } from '../../engine/render/picture/mode';
import { drawsMarkLayer } from '../../engine/render/debug-picture/marks';
import type { Cell, FrameReading, WorldLevel } from '../../engine/render/level/world';
import type { PlaceAsked } from '../../universe/address/faces';
import type { WebRequest } from '../../universe/web/gives';
import { systemThings } from '../worlds/system-things';
import { untilLoaded } from '../until-loaded';
import type { Plug } from './contract';
import { facesFor } from './faces';
import { giverOf, isOn, valueOf } from './register';
import { neededAt } from './need';

type Levels = Record<string, WorldLevel<Cell>>;
interface Later { readonly plugs: readonly Plug[]; readonly universe: WebRequest; host(plug: Plug): WorldHost }
const overlayFor = (id: string, { debug }: BareRequest) => pictureMode(debug.system) ? debug.overlays?.find(({ marks }) => marks.world?.startsWith(id + '/')) : undefined;
const viewForWorld = (id: string, request: BareRequest): BareRequest => {
  const overlay = overlayFor(id, request);
  return overlay ? { ...request, debug: { ...request.debug, system: overlay.marks.world } } : request;
};
export const mayName = (id: string, level: string) => level === id || level.startsWith(id + '/');

export class OpenWorlds {
  private worlds: (readonly [string, OpenWorld])[];
  private readonly asked = new Map<string, Promise<OpenWorld>>();
  private readonly fresh = new Set<OpenWorld>();
  private readonly inactive = new Set<string>();
  private readonly under = new Map<string, readonly string[]>([['things', ['ground']]]);
  private items?: BareRequest['items'];
  private changeMarks?: BareRequest['changeMarks'];
  private told: string[] = [];

  constructor(open: Readonly<Record<string, OpenWorld>> = {}, private readonly later?: Later, readonly groundTake?: WorldHost['take']) {
    this.worlds = Object.entries(open);
    for (const { id, world } of later?.plugs ?? []) {
      if (world?.under) this.under.set(id, world.under.map(parent => typeof parent === 'string' ? parent : parent.level));
      if (world?.when) this.inactive.add(id);
    }
  }

  get universe() { return this.later?.universe; }

  start() {
    for (const plug of this.later?.plugs ?? []) if (!plug.world!.under && !plug.world!.when) this.ask(plug);
  }

  async ahead(level: string) {
    for (const plug of this.later?.plugs ?? []) if (this.under.get(plug.id)?.includes(level) && !plug.world?.when) await this.load(plug);
  }

  prime(place: PlaceAsked) {
    for (const plug of this.later?.plugs ?? []) if (plug.world?.prime) {
      this.ask(plug, place);
    }
  }

  private ask(plug: Plug, place?: PlaceAsked) {
    const ready = this.load(plug);
    if (place) heard(ready.then(world => world.prime?.(place)), plug.name);
  }

  private load(plug: Plug) {
    const asked = this.asked.get(plug.id);
    if (asked) return asked;
    const host = this.later!.host(plug);
    const ready = untilLoaded(plug.name, () => plug.world!.open(host));
    this.asked.set(plug.id, ready);
    heard(ready.then(world => {
      this.fresh.add(world);
      this.worlds = [...this.worlds, [plug.id, world] as const].sort(([a], [b]) => a < b ? -1 : 1);
      host.wake();
    }), plug.name);
    return ready;
  }

  begin(request: BareRequest) {
    this.told = [];
    if (request.items) this.items = request.items;
    if (request.changeMarks !== undefined) this.changeMarks = request.changeMarks;
    if (this.later) for (const plug of this.later.plugs) {
      if (!plug.world?.when) continue;
      if (!neededAt(plug.id, plug.world.when, request, this.later.universe.how)) this.inactive.add(plug.id);
      else {
        if (this.inactive.delete(plug.id)) {
          const existing = this.worlds.find(([id]) => id === plug.id)?.[1];
          if (existing) this.fresh.add(existing);
        }
        if (!plug.world.under) this.ask(plug);
      }
    }
    for (const [id, world] of this.worlds) if (!this.inactive.has(id)) {
      const own = viewForWorld(id, request);
      const fresh = this.fresh.delete(world);
      const withItems = fresh && this.items && own.items === undefined ? { items: this.items } : undefined;
      const withMarks = fresh && this.changeMarks !== undefined && own.changeMarks === undefined ? { changeMarks: this.changeMarks } : undefined;
      world.begin?.(withItems || withMarks ? { ...own, ...withItems, ...withMarks } : own);
    }
  }
  news(request: BareRequest) { return this.worlds.some(([id, world]) => !this.inactive.has(id) && world.news?.(request)); }

  levels(ask: WorldAsk): { roots: string[]; spaces: FlatSpace[]; levels: Levels } {
    const roots: string[] = [], spaces: FlatSpace[] = [], levels: Levels = {};
    for (const [id, world] of this.worlds) {
      if (this.inactive.has(id)) continue;
      const made = attempt(() => world.levels({ ...ask, request: viewForWorld(id, ask.request) }), why => ({ kind: 'threw', why: String(why) }));
      if (!made.ok) { this.told.push(`${id}: ${made.error.why}`); continue; }
      for (const [name, level] of Object.entries(made.value)) {
        if (mayName(id, name)) levels[name] = name === 'things' ? systemThings(world, ask) : level;
        else this.told.push(`${id}: name the level ${name} ${id} or ${id}/...`);
      }
      if (!this.under.has(id)) roots.push(...world.roots);
      spaces.push(...world.spaces ?? []);
    }
    return { roots, spaces, levels };
  }

  hang(levels: Levels) {
    for (const parent of new Set([...this.under.values()].flat())) {
      const level = levels[parent];
      if (!level) continue;
      const more = this.worlds.flatMap(([id, world]) => this.under.get(id)?.includes(parent) ? world.roots.filter(name => levels[name]) : []);
      const waits = this.later?.plugs.filter(plug => this.under.get(plug.id)?.includes(parent) && !this.asked.has(plug.id) && !this.inactive.has(plug.id)) ?? [];
      if (more.length || waits.length) levels[parent] = this.hung(level, more, waits);
    }
  }
  private hung(level: WorldLevel<Cell>, more: readonly string[], waits: readonly Plug[]): WorldLevel<Cell> {
    return {
      ...level.steady && { steady: true },
      ...level.gathersStanding && { gathersStanding: true },
      here: (cell, eye) => level.here(cell, eye),
      size: (item, eye) => level.size(item, eye),
      flat: (item, eye, scene, radiusPx, errorPx) => level.flat(item, eye, scene, radiusPx, errorPx),
      children: (item, eye) => level.children(item, eye),
      attached: (item, eye) => {
        for (const plug of waits) this.ask(plug);
        const own = level.attached?.(item, eye);
        return own?.length ? [...own, ...more] : more;
      },
    };
  }

  draw(out: FlatScene, request: BareRequest, reading?: FrameReading) {
    const collection = out.markCollection;
    for (const [id, world] of this.worlds) if (!this.inactive.has(id)) {
      const overlays = collection?.rows.filter(({ marks }) => marks.world?.startsWith(id + '/')) ?? [];
      if (overlays.length && collection && world.drawView) {
        for (const overlay of overlays) {
          const before = out.groups.map(rows => rows.count);
          const [, view] = overlay.marks.world!.split('/');
          out.markLayers = new Set((['lines', 'marks', 'letters', 'patches'] as const).filter(layer => drawsMarkLayer(overlay.marks, layer)));
          world.drawView(out, view!, request, reading, overlay.marks);
          collection.add(overlay, before, out.groups.map(rows => rows.count));
        }
        out.markLayers = collection.layersAt('');
      } else {
        const [owner, view] = request.debug.system?.split('/') ?? [];
        if (owner === id && view) world.drawView?.(out, view, request, reading, request.debug.markView);
      }
      world.drawPicture?.(out);
    }
  }

  about(key: string) {
    for (const [, world] of this.worlds) {
      const told = world.about?.(key);
      if (told) return told;
    }
  }

  get late() {
    const here = new Set(this.worlds.map(([id]) => id));
    return [...[...this.asked.keys()].filter(id => !here.has(id) && !this.inactive.has(id)),
      ...this.worlds.flatMap(([id, world]) => this.inactive.has(id) ? [] : world.late ?? [])];
  }
  get faults() { return [...this.told, ...this.worlds.flatMap(([id, world]) => this.inactive.has(id) ? [] : world.faults ?? [])]; }
  get room() { return this.worlds.find(([id, { room }]) => room && !this.inactive.has(id))?.[1].room; }
  get leftOut() { return this.worlds.reduce((sum, [id, world]) => sum + (this.inactive.has(id) ? 0 : world.leftOut ?? 0), 0); }
  get count() { return this.worlds.reduce((sum, [, world]) => sum + (world.count ?? 0), 0); }
  get held() { return Object.fromEntries(this.worlds.map(([id, world]) => [id, world.held ?? world])); }
}

export function openPlugs(list: readonly Plug[], universe: WebRequest, wake: () => void, shared?: ReturnType<typeof facesFor>) {
  const { how } = universe, take = shared ?? facesFor(list, universe);
  const ground = giverOf(list, 'ground');
  return new OpenWorlds({}, { universe, plugs: list.filter(plug => plug.world && isOn(plug, how)),
    host: plug => ({ ...universe, take: take(plug), jobs: existingWork, wake, cause: name => valueOf(plug, name, how) }) }, ground && isOn(ground, how) ? take(ground) : undefined);
}
