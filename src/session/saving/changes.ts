import { CELLS, direction, nodeAt } from '../../core/math/geometry/cube';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { ChangeMark } from '../../engine/render/frame/choice';
import type { BodyScene, Sphere } from '../../engine/simulate/worlds/scene';
import { groundOf } from '../../engine/simulate/surface/frame';
import { addressKey, galaxyAddrKey, groundTileKey, isFullStar, type ChangeAddress, type ChangeScope, type GroundTileId } from '../../names/change/address';
import type { ChangeRecord } from '../../names/change/record';
import type { UniverseChanges } from '../../names/change/updates';
import type { GroundTileDiff } from '../../names/place/ground-tile';
import type { GalaxyAt } from '../../universe/address/index';
import { starPart } from '../../universe/address/place-key';
import { starKey, type StarAt } from '../../names/place/where';
import { designsFromRecords } from './designs';
import { groundTileStats } from './ground-edit';
import { groupedChangeEntries, type GroupedChangeItem } from './history';
import { routesFromRecords } from './routes';
import { describeSight, SIGHT_FIELD, sightFromRecords } from './sight';
import { writtenSight } from '../../universe/time/sight';

export interface BareChangeEntry {
  key: string;
  scope: ChangeScope;
  address: ChangeAddress;
  field: string;
  op: 'set' | 'add' | 'remove' | 'tile';
  label: string;
  summary: string;
  fly(): boolean | Promise<boolean>;
  undo(): boolean;
}

export interface BareChangeHost {
  readonly changes: UniverseChanges;
  flyToChange(key: string): boolean | Promise<boolean>;
  undoChange(key: string): boolean;
}

export interface BareSystemContext {
  star: StarAt;
  frameId: string;
  balls(): Sphere[] | undefined;
  scene: BodyScene | null;
  knownFrameIds: readonly string[];
}

export function groundTileDirection({ face, level, i, j }: GroundTileId): Vec3 {
  return direction(face, nodeAt(level, i * CELLS + CELLS / 2), nodeAt(level, j * CELLS + CELLS / 2));
}

interface OnBody { body: string; scope: ChangeMark['scope']; ground?: Vec3 }

export class ChangeMarks {
  private store?: UniverseChanges;
  private version = -1;
  private of = '';
  private frameId = '';
  private star?: StarAt;
  private galaxy?: GalaxyAt;
  private stars: ChangeMark[] = [];
  private bodies: OnBody[] = [];
  private marks: ChangeMark[] = [];
  private balls?: Sphere[];
  private readonly byId = new Map<string, Sphere>();

  private gather(changes: UniverseChanges, galaxy: GalaxyAt, star: StarAt | undefined) {
    this.stars = [];
    if (changes.hasGalaxyEdits(galaxy) || changes.atAddress(galaxyAddrKey(galaxy)).records.length > 0) {
      this.stars.push({ frame: this.frameId, position: [0, 0, 0], scope: 'galaxy' });
    }
    for (const s of changes.changedStars(galaxy)) {
      const at = isFullStar(s) ? s.at : star && starKey(s) === starKey(star) ? star.at : undefined;
      if (at) this.stars.push({ frame: this.frameId, position: [at[0], at[1], at[2]], scope: 'star' });
    }
    this.bodies = [];
    if (!star) return;
    const seenGround = new Set<string>();
    for (const body of changes.changedBodies(galaxy, star)) {
      this.bodies.push({ body, scope: 'body' });
      for (const tile of changes.groundTilesForBody(galaxy, star, body)) {
        seenGround.add(`${body}\x1f${groundTileKey(tile.address.ground)}`);
        this.bodies.push({ body, scope: 'ground', ground: groundTileDirection(tile.address.ground) });
      }
    }
    for (const { address: a } of changes.seenAt(galaxy, star).changes) {
      if (!a.body || !a.ground || a.thing) continue;
      const slot = `${a.body}\x1f${groundTileKey(a.ground)}`;
      if (seenGround.has(slot)) continue;
      seenGround.add(slot);
      this.bodies.push({ body: a.body, scope: 'ground', ground: groundTileDirection(a.ground) });
    }
    for (const { address: a } of changes.thingsOf(galaxy, star)) this.bodies.push({ body: a.body!, scope: 'thing', ...a.ground ? { ground: groundTileDirection(a.ground) } : {} });
  }

  update(changes: UniverseChanges, of: string, frameId: string, at: () => GalaxyAt, system?: BareSystemContext | null): ChangeMark[] {
    const star = system?.star;
    let moved = false;
    if (changes !== this.store || changes.version !== this.version || of !== this.of || frameId !== this.frameId || star !== this.star) {
      this.store = changes; this.version = changes.version; this.of = of; this.frameId = frameId; this.star = star; this.galaxy = at();
      this.gather(changes, this.galaxy, star); moved = true;
    }
    const balls = system?.balls();
    if (balls !== this.balls) { this.balls = balls; this.byId.clear(); for (const b of balls ?? []) this.byId.set(b.id, b); }
    let n = this.stars.length;
    for (const m of this.bodies) {
      const ball = this.byId.get(m.body);
      if (!ball || !system) continue;
      const ground = m.ground && system.scene ? groundOf(system.scene, m.body) : '', onGround = !!ground && system.knownFrameIds.includes(ground);
      const frame = onGround ? ground : system.frameId, was = this.marks[n];
      const x = onGround ? m.ground![0] * ball.radiusM : ball.position[0], y = onGround ? m.ground![1] * ball.radiusM : ball.position[1], z = onGround ? m.ground![2] * ball.radiusM : ball.position[2];
      if (!moved && was && was.frame === frame && was.position[0] === x && was.position[1] === y && was.position[2] === z) { n++; continue; }
      if (!moved) { moved = true; this.marks = this.marks.slice(); }
      this.marks[n++] = { frame, position: [x, y, z], scope: m.scope };
    }
    if (moved || n !== this.marks.length) {
      const next = this.marks.slice(0, n);
      for (let i = 0; i < this.stars.length; i++) next[i] = this.stars[i]!;
      this.marks = next;
    }
    return this.marks;
  }
}

function placeLabel(a: ChangeAddress): string {
  return a.thing ? `Thing ${a.thing} on ${a.body}`
    : a.ground ? `Ground on ${a.body}`
      : a.body ? `Body ${a.body}`
        : a.star ? `Star ${isFullStar(a.star) ? a.star.seed : starPart(a.star.in)}`
          : `Galaxy ${galaxyAddrKey(a.galaxy)}`;
}

function describeRecord(rec: ChangeRecord): { label: string; summary: string } {
  const where = placeLabel(rec.address);
  if (rec.op === 'add') return { label: where, summary: `Added ${String(rec.value ?? '')}`.trim() };
  if (rec.op === 'remove') return { label: where, summary: 'Taken away' };
  return { label: `${where} · ${rec.field}`, summary: String(rec.value ?? '') };
}

function describeTile(tile: GroundTileDiff): { label: string; summary: string } {
  const g = tile.address.ground;
  const { editedPoints, minDeltaM, maxDeltaM } = groundTileStats(tile);
  const range = minDeltaM === maxDeltaM ? `${maxDeltaM} m` : `${minDeltaM} to ${maxDeltaM} m`;
  return {
    label: `Ground ${tile.address.body} · face ${g.face} L${g.level} (${g.i}, ${g.j})`,
    summary: `${editedPoints} ${editedPoints === 1 ? 'point' : 'points'} changed (${range})`,
  };
}

function describeGrouped(entry: GroupedChangeItem): { field: string; op: BareChangeEntry['op']; label: string; summary: string } {
  if (entry.tile) return { field: 'ground.tile', op: 'tile', ...describeTile(entry.tile) };
  if (entry.kind === 'sight') {
    const sight = sightFromRecords(entry.records);
    return {
      field: SIGHT_FIELD,
      op: 'set',
      label: `${placeLabel(entry.address)} · way of seeing time`,
      summary: sight.ok ? describeSight(sight.value) : sight.error.kind,
    };
  }
  if (entry.kind === 'route') {
    const routes = routesFromRecords(entry.records);
    const route = routes.ok ? routes.value[0] : undefined;
    return {
      field: `@saving.route.${entry.groupId}`,
      op: 'set',
      label: `Route ${route?.name ?? entry.groupId}`,
      summary: route ? `${route.mode} to ${route.to}` : 'Route',
    };
  }
  if (entry.kind === 'design') {
    const designs = designsFromRecords(entry.records);
    const design = designs.ok ? designs.value[0] : undefined;
    return {
      field: `@saving.design.${entry.groupId}`,
      op: 'set',
      label: `Design ${design?.name ?? entry.groupId}`,
      summary: design ? `from ${design.recipe.base}` : 'Design',
    };
  }
  const rec = entry.records[0]!;
  return { field: rec.field, op: rec.op, ...describeRecord(rec) };
}

export function bareChangeList(host: BareChangeHost): BareChangeEntry[] {
  return groupedChangeEntries(host.changes).map(entry => {
    const { field, op, label, summary } = describeGrouped(entry);
    return {
      key: entry.key, scope: entry.scope, address: entry.address, field, op, label, summary,
      fly: () => host.flyToChange(entry.key),
      undo: () => host.undoChange(entry.key),
    };
  });
}

function summarizeGroupedEntry(entry: GroupedChangeItem, n: number) {
  const { address, scope, kind, tile, records, since, order } = entry;
  const { star, body } = address;
  const head = { n, kind, scope, address: addressKey(address), ...star ? { star: isFullStar(star) ? star.seed : starPart(star.in) } : {}, ...body ? { body } : {} };
  if (tile) return { ...head, field: 'ground.tile', ground: tile.address.ground, ...groundTileStats(tile), since, order };
  if (kind === 'sight') {
    const sight = sightFromRecords(records);
    return {
      ...head,
      field: SIGHT_FIELD,
      ...(sight.ok ? { sight: writtenSight(sight.value), words: describeSight(sight.value) } : { fault: sight.error }),
      since,
      order,
    };
  }
  if (kind === 'route') {
    const routes = routesFromRecords(records);
    const route = routes.ok ? routes.value[0] : undefined;
    return {
      ...head,
      field: `@saving.route.${entry.groupId}`,
      ...(route ? { route: { id: route.id, name: route.name, mode: route.mode, to: route.to, depart: String(route.departMoment), pushMps2: route.pushMps2, durationS: route.durationS } } : {}),
      since,
      order,
    };
  }
  if (kind === 'design') {
    const designs = designsFromRecords(records);
    const design = designs.ok ? designs.value[0] : undefined;
    return {
      ...head,
      field: `@saving.design.${entry.groupId}`,
      ...(design ? { design: { id: design.id, name: design.name, base: design.recipe.base, blended: design.recipe.blended, loans: design.recipe.lent.length } } : {}),
      since,
      order,
    };
  }
  const rec = records[0]!;
  return { ...head, op: rec.op, field: rec.field, value: rec.value, since, order };
}

export function summarizeChangeList(store: UniverseChanges) {
  const entries = groupedChangeEntries(store);
  return {
    changes: entries.map((entry, n) => summarizeGroupedEntry(entry, n)),
    looking: store.looking,
    clashes: store.clashes().length,
    canUndo: store.canUndo,
    canRedo: store.canRedo,
    unplaced: store.unplaced.map(u => ({ body: u.change.address.body, field: u.change.field, why: u.why })),
  };
}
