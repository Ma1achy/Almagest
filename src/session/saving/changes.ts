import { CELLS, direction, nodeAt } from '../../core/math/geometry/cube';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { ChangeMark } from '../../engine/render/frame/choice';
import type { BodyScene, Sphere } from '../../engine/simulate/worlds/scene';
import { groundOf } from '../../engine/simulate/surface/frame';
import { galaxyAddrKey, type ChangeAddress, type ChangeScope, type GroundTileId } from '../../names/change/address';
import { isTile, type ChangeRecord } from '../../names/change/record';
import type { UniverseChanges } from '../../names/change/updates';
import type { GroundTileDiff } from '../../names/place/ground-tile';
import type { GalaxyAt } from '../../universe/address/index';
import type { StarAt } from '../../names/place/where';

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
    if (changes.hasGalaxyEdits(galaxy)) this.stars.push({ frame: this.frameId, position: [0, 0, 0], scope: 'galaxy' });
    for (const s of changes.changedStars(galaxy)) this.stars.push({ frame: this.frameId, position: [s.at[0], s.at[1], s.at[2]], scope: 'star' });
    this.bodies = [];
    if (!star) return;
    for (const body of changes.changedBodies(galaxy, star)) {
      this.bodies.push({ body, scope: 'body' });
      for (const tile of changes.groundTilesForBody(galaxy, star, body)) this.bodies.push({ body, scope: 'ground', ground: groundTileDirection(tile.address.ground) });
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

function describeRecord(rec: ChangeRecord): { label: string; summary: string } {
  const a = rec.address;
  const where = a.thing ? `Thing ${a.thing} on ${a.body}`
    : a.ground ? `Ground on ${a.body}`
      : a.body ? `Body ${a.body}`
        : a.star ? `Star ${a.star.seed}`
          : `Galaxy ${galaxyAddrKey(a.galaxy)}`;
  if (rec.op === 'add') return { label: where, summary: `Added ${String(rec.value ?? '')}`.trim() };
  if (rec.op === 'remove') return { label: where, summary: 'Taken away' };
  return { label: `${where} · ${rec.field}`, summary: String(rec.value ?? '') };
}

function describeTile(tile: GroundTileDiff): { label: string; summary: string } {
  const g = tile.address.ground;
  let edited = 0;
  for (let i = 0; i < tile.deltas.length; i++) if (tile.deltas[i] !== 0) edited++;
  return {
    label: `Ground ${tile.address.body} · face ${g.face} L${g.level} (${g.i}, ${g.j})`,
    summary: `${edited} points changed, not drawn yet`,
  };
}

export function bareChangeList(host: BareChangeHost): BareChangeEntry[] {
  return host.changes.entries().map(({ key, scope, record, tile }) => {
    const x = tile ?? record!, { label, summary } = isTile(x) ? describeTile(x) : describeRecord(x);
    return {
      key, scope, address: x.address, field: isTile(x) ? 'ground.tile' : x.field, op: isTile(x) ? 'tile' as const : x.op, label, summary,
      fly: () => host.flyToChange(key),
      undo: () => host.undoChange(key),
    };
  });
}
