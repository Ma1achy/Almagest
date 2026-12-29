import { faceOf } from '../../core/math/geometry/cube';
import { universeFrame, type Frame, type Vec3 } from '../../core/physics/frames/coordinates';
import type { BareRequest } from '../../engine/render/frame/choice';
import type { BodyScene } from '../../engine/simulate/worlds/scene';
import { SCREEN, type FlatScene } from '../../engine/render/debug-picture/scene';
import type { GroundBody, SystemStar } from '../../engine/render/level/system';
import type { StarHome } from '../../engine/render/star-life/level';
import type { Cell, Eye, World, WorldLevel } from '../../engine/render/level/world';
import type { Jobs } from '../../engine/run/jobs/queue';
import type { FieldChoice } from '../../makers/cosmos/galaxy/types';
import type { FieldAddress } from '../../search/field/site';
import type { FieldView } from '../../search/field/page';
import { catalogueAddress } from '../galaxy/scene';
import type { AskField } from './ask';
import { FieldQueue, type Want } from './queue';
import { FieldScale, say, seenRange } from './scale';
import type { FieldDebug } from './wire';
import { FieldPointer } from './pointer';
import * as draw from './draw';
import type { UniverseChanges } from '../../names/change/updates';
import type { Common } from '../../universe/common';
import type { StarPlace } from '../../universe/address';
import { placeParts } from '../../universe/address/place-key';
import { pictureAddress } from '../inquiry/picture-address';
import type { PatchView } from '../things/ground';

type Chosen = FieldChoice['list'][number];
interface Galaxy { kind: 'galaxy'; address: string; at: Frame; radiusPx: number }
interface Body { kind: 'body'; address: string; body: GroundBody; radiusPx: number }
interface Ground { kind: 'patch'; address: string; frame: string; scene: number; points: Vec3[]; level: number; face: number; i: number; j: number; widthPx: number; squares: Float64Array }
type Node = Galaxy | Body | Ground;

// source: a cell of a field stays wide enough to read its colour
const CELL_PX = 8;
// source: five nodes of the coarsest page, a cell apart; a galaxy that is smaller has no room for a field
const GALAXY_PX = 2 * CELL_PX;
// source: nodes a side; each step of 2^k + 1 keeps the nodes of the one before (field-page.ts allows 65)
const LADDERS: Record<string, readonly number[]> = { web: [5, 17, 65], disc: [5, 17, 65], space: [5, 17, 65], globe: [5, 17, 33], ground: [5], orbit: [33], belt: [33] };
// source: reads well for the web round a galaxy (bench, 26 Dec 2026, seed 1)
const WEB_HALF_MPC = 100;
// source: seven disc scale lengths, a scale length being 0.55 scene units (makers/cosmos/galaxy/scene/units.ts)
const DISC_HALF_UNITS = 7 * .55;
const WHOLE_SYSTEM = ['system', 'space', 'belt'];
const ROW = 16;
// source: the materials of a made world and the biomes are each no more than this
const MOST_NAMED = 12;

export interface Entry { text: string; colour?: number; grey?: boolean }

export function fieldPageName(field: string, node: string, part: string, depthBar: number | undefined, ticks: string, changes: number): string {
  return [field, node, part, depthBar ?? '', ticks, changes].join('|');
}

export class FieldViews {
  private readonly queue: FieldQueue;
  private data?: BareRequest;
  private readonly systems = new Map<string, { scene: { of?: StarPlace } }>();
  private fieldState?: FieldDebug['fieldState'];
  private get changeCount() { return this.fieldState?.revision ?? this.changes?.version ?? 0; }
  private get recipe() { return this.fieldState?.how ?? this.how; }
  private nodes = new Map<string, Node>();
  private patchNodes: Ground[] = [];

  lines: Entry[][] = [];

  constructor(jobs: () => Pick<Jobs, 'request'>, ask: AskField, wake: () => void, private readonly film = false,
    private readonly changes?: UniverseChanges, private readonly how?: Common) {
    this.queue = new FieldQueue(jobs, ask, wake);
  }

  get waiting() { return this.queue.waiting; }
  private get choice() { return this.data?.debug.fields; }

  begin(data: BareRequest, supplied: BodyScene | null) {
    this.data = data;
    this.systems.clear();
    if (supplied) this.systems.set(supplied.frame.id, { scene: supplied });
    const { fieldState } = data.debug as FieldDebug;
    if (fieldState) this.fieldState = fieldState;
    this.nodes = new Map();
    this.patchNodes = [];
    if (!data.debug.fields) this.queue.want([]);
  }

  hang(world: World): World {
    if (!this.choice) return world;
    const levels: Record<string, WorldLevel<Cell>> = { ...world.levels };
    for (const name of ['galaxies', 'systems']) {
      const level = levels[name];
      if (!level) continue;
      levels[name] = {
        ...level,
        here: (parent, eye) => {
          const source = name === 'systems' ? this.hearSystem(parent as SystemStar) : parent;
          const items = [...level.here(source, eye)];
          for (const item of items) this.note(name, level, item, eye);
          return items;
        },
        size: (item, eye) => level.size(item, eye),
        children: (item, eye) => level.children(item, eye),
        flat: (item, eye, scene, radiusPx, errorPx) => level.flat(item, eye, scene, radiusPx, errorPx),
      };
    }
    return { ...world, levels };
  }

  private hearSystem(parent: SystemStar): SystemStar {
    return { ...parent, materialize: () => {
      const read = parent.materialize();
      if (read) this.systems.set(read.scene.frame.id, read);
      return read;
    } };
  }

  private note(level: string, of: WorldLevel<Cell>, item: Cell, eye: Eye) {
    const { radiusM, distanceM } = of.size(item, eye), radiusPx = eye.focalPx * radiusM / Math.max(distanceM, radiusM / 100, 1);
    if (level === 'galaxies') this.nodes.set(item.address, { kind: 'galaxy', address: item.address, at: (item as StarHome).galaxy.frame, radiusPx });
    else if (!(item as GroundBody).ring) this.nodes.set(item.address, { kind: 'body', address: item.address, body: item as GroundBody, radiusPx });
  }

  get patches(): PatchView | undefined {
    if (!this.film && !this.choice?.list.some(f => f.shape === 'ground' && !f.why)) return;
    return { add: (scene, points, level, _page, squares) => {
      const middle = points[(points.length - 1) / 2]!, { face, u, v } = faceOf(middle.map(x => x / Math.hypot(...middle)) as Vec3);
      const side = 2 ** level, cell = (x: number) => Math.min(side - 1, Math.floor((x + 1) * side / 2));
      this.patchNodes.push({ kind: 'patch', address: '', frame: '', scene, points, level, face, i: cell(u), j: cell(v),
        widthPx: Math.sqrt(squares.reduce((a, b) => a + b, 0)), squares });
    } };
  }

  private bodies() { return [...this.nodes.values()].filter((n): n is Body => n.kind === 'body'); }

  private targets(shape: string): Node[] {
    const all = [...this.nodes.values()];
    const widest = all.filter((n): n is Galaxy => n.kind === 'galaxy').sort((a, b) => b.radiusPx - a.radiusPx);
    if (shape === 'epoch' || shape === 'web') return widest.slice(0, 1);
    if (shape === 'halo' || shape === 'disc' || shape === 'region') return widest.filter((n, i) => !i || n.radiusPx > GALAXY_PX);
    const bodies = this.bodies(), suns = bodies.filter(n => n.body.sphere.albedo === undefined);
    if (WHOLE_SYSTEM.includes(shape)) {
      const systems = new Map<string, Body>();
      for (const sun of suns) {
        const id = sun.body.system.id, there = systems.get(id);
        if (!there || sun.radiusPx > there.radiusPx) systems.set(id, sun);
      }
      return [...systems.values()];
    }
    if (shape === 'sun') return suns;
    if (shape === 'ground') return this.patchNodes;
    const worlds = bodies.filter(n => n.body.sphere.albedo !== undefined);
    return shape === 'globe' ? worlds.filter(n => n.body.sphere.land || n.body.sphere.planet?.giant) : worlds;
  }

  private where(node: Node): FieldAddress | string {
    const { data } = this, seed = data!.seed ?? 1, ticks = String(data!.time), changes = this.changeCount;
    const at = { seed, ticks, changes, how: this.recipe };
    const owner = node.kind === 'patch' ? this.bodies().find(b => b.body.own?.id === node.frame) : node;
    if (!owner) return 'not in yet: no body for this ground';
    if (owner.kind === 'galaxy') {
      const galaxy = catalogueAddress(owner.address);
      return galaxy.ok ? { ...at, galaxy: galaxy.value } : 'not in yet: ' + galaxy.error.kind;
    }
    const key = pictureAddress(owner.address, this.systems);
    if (!key) return 'not in yet for a system without a catalogue place';
    const parsed = placeParts(key);
    if (!parsed.ok) return 'not in yet for a system without a catalogue place';
    const { star, galaxy: galaxyKey } = parsed.value, galaxy = catalogueAddress(galaxyKey);
    if (!galaxy.ok) return 'not in yet: ' + galaxy.error.kind;
    const { sphere } = owner.body;
    if (node.kind === 'patch') {
      const { face, level, i, j } = node;
      return { ...at, galaxy: galaxy.value, star, body: sphere.id, ground: { face, level, i, j } };
    }
    return { ...at, galaxy: galaxy.value, star, ...sphere.albedo === undefined ? { sun: sphere.id } : { body: sphere.id } };
  }

  private views(field: Chosen, node: Node, side: number): { part: string; view: FieldView }[] {
    const scene = node.kind === 'galaxy' ? node.at : this.data!.frames.scene;
    switch (field.shape) {
      case 'web': {
        const centre = scene.cell.map((c, i) => c + scene.offset[i]! / scene.parent!.cellSize!) as Vec3;
        return [{ part: '', view: { side, halfMpc: WEB_HALF_MPC, centre: { webMpc: centre } } }];
      }
      case 'disc': {
        const halfKpc = DISC_HALF_UNITS * scene.unitPc / 1000, plane = { side, halfKpc };
        return this.choice!.layout === 'height' ? [{ part: '', view: plane }] : [{ part: '', view: plane }, { part: 'across', view: { ...plane, edge: true } }];
      }
      case 'space': return [{ part: '', view: { side, halfM: this.reachM((node as Body).body.system.id), centre: { systemM: [0, 0, 0] } } }];
      case 'globe': return [0, 1, 2, 3, 4, 5].map(face => ({ part: 'face' + face, view: { side, face, centre: { depthBar: this.data!.depthBar } } }));
      case 'ground': {
        const n = node as Ground, width = 2 / 2 ** n.level;
        return [{ part: '', view: { side, face: n.face, u: -1 + (n.i + .5) * width, v: -1 + (n.j + .5) * width, halfFace: width / 2, centre: { groundLevel: n.level } } }];
      }
      default: return [{ part: '', view: { side } }];
    }
  }

  // source: 1.6 times the farthest body reads well (bench, 26 Dec 2026), at least round 1 au
  private reachM(system: string) {
    const bodies = this.bodies().filter(body => body.body.system.id === system);
    return 1.6 * Math.max(1.5e11, ...bodies.map(body => Math.hypot(...body.body.sphere.position)));
  }

  private nodePx(field: Chosen, node: Node) {
    if (node.kind === 'patch') return node.widthPx / 2;
    if (field.shape === 'web' && node.kind === 'galaxy') return node.radiusPx * WEB_HALF_MPC * 1000 / (node.at.radius * node.at.unitPc / 1000);
    if (field.shape === 'disc' && node.kind === 'galaxy') return node.radiusPx * DISC_HALF_UNITS / node.at.radius;
    if (field.shape === 'space' && node.kind === 'body') return node.radiusPx * this.reachM(node.body.system.id) / node.body.sphere.radiusM;
    return node.radiusPx;
  }

  private slot(field: Chosen, node: Node, part: string) {
    const name = node.kind === 'patch' ? [node.frame, node.level, node.face, node.i, node.j].join('/') : node.address;
    return fieldPageName(field.id, name, part, field.shape === 'globe' ? this.data!.depthBar : undefined, String(this.data!.time), this.changeCount);
  }

  draw(out: FlatScene) {
    this.lines = [];
    if (this.film) for (const p of this.patchNodes) draw.outline(out, p.scene, p.points);
    const asked = this.ask(out);
    if (!asked) {
      for (const p of this.patchNodes) draw.patch(undefined, out, p.scene, p.points, p.level, undefined, undefined);
      return;
    }
    const { fields, nodes, scales, notes } = asked;
    this.seen(fields, scales);
    this.paint(out, fields, nodes, scales);
    this.legend(scales, notes, fields);
    if (!this.film) this.write(out);
  }

  ask(out: FlatScene) {
    const { choice, data } = this;
    if (!choice || !data) return;
    for (const p of this.patchNodes) {
      p.frame = out.spaces[p.scene]!.frame.id;
      p.address = [p.frame, p.level, p.face, p.i, p.j].join('/');
    }
    const fields = choice.list.filter(f => !f.why), wants: Want[] = [], notes = new Map<string, string>();
    const nodes = new Map(fields.map(f => [f.id, this.targets(f.shape)]));
    const scales = new Map(fields.map(f => [f.id, new FieldScale()]));
    for (const field of fields) {
      const ladder = LADDERS[field.shape] ?? [2];
      if (!nodes.get(field.id)!.length) notes.set(field.id, 'nothing of it in the picture');
      for (const node of nodes.get(field.id)!) {
        const address = this.where(node);
        if (typeof address === 'string') { notes.set(field.id, address); continue; }
        const px = this.nodePx(field, node);
        for (const { part } of this.views(field, node, ladder[0]!)) {
          const slot = this.slot(field, node, part), held = this.queue.page(slot), failure = this.queue.failure(slot);
          if (failure) notes.set(field.id, 'failed: ' + failure);
          if (held) scales.get(field.id)!.add(held.page);
          let step = held ? ladder.indexOf(held.side) : 0;
          if (held && held.ticks === String(data.time) && held.changes === this.changeCount && step + 1 < ladder.length && 2 * px / (held.side - 1) > CELL_PX) step++;
          const view = this.views(field, node, ladder[step]!).find(v => v.part === part)!.view;
          wants.push({ slot, side: ladder[step]!, errorPx: 2 * px / (ladder[step]! - 1), request: { address, field: field.id, view, edits: this.fieldState?.edits } });
        }
      }
    }
    this.queue.want(wants);
    return { fields, nodes, scales, notes };
  }

  private seen(fields: readonly Chosen[], scales: Map<string, FieldScale>) {
    for (const field of fields) {
      if (field.shape !== 'ground') continue;
      const range = seenRange(this.patchNodes.flatMap(node => {
        const page = this.queue.page(this.slot(field, node, ''))?.page;
        return page && !page.labels.length ? [{ squares: node.squares, values: page.values.map((v, i) => page.rgba[4 * i + 3] ? v : NaN) }] : [];
      }));
      if (range) scales.get(field.id)!.keep(range);
    }
  }

  private paint(out: FlatScene, fields: readonly Chosen[], nodes: Map<string, Node[]>, scales: Map<string, FieldScale>) {
    const data = this.data!, { frames } = data, height = data.debug.fields!.layout === 'height';
    const pointer = new FieldPointer(data.camera, frames, data.time, data.debug.fields!.pointer);
    const universe = frames.scene.parent ?? universeFrame();
    const lines = new Map<string, number>(), ordinal = new Map<string, number>();
    const ground = fields.filter(f => f.shape === 'ground');
    for (const field of fields) {
      const nth = ordinal.get(field.shape) ?? 0;
      ordinal.set(field.shape, nth + 1);
      if (height && nth === 1 && field.shape !== 'ground') continue;
      const second = height && nth === 0 ? fields.filter(f => f.shape === field.shape)[1] : undefined;
      const sideStep = height ? Math.max(0, nth - 1) : nth;
      for (const node of nodes.get(field.id)!) {
        if (field.shape === 'ground') break;
        const place = this.stand(out, node), at = node.kind === 'galaxy' ? node.at : frames.scene;
        for (const { part } of this.views(field, node, 2)) {
          const held = this.queue.page(this.slot(field, node, part))?.page;
          if (!held) continue;
          const high = second && this.queue.page(this.slot(second, node, part))?.page;
          const raise = high && { page: high, scale: scales.get(second.id)! };
          const fits = raise && raise.page.side === held.side ? raise : undefined;
          const stand: draw.Stand = { scene: out, ...place, scale: scales.get(field.id)!, pointer, name: field.name, unit: field.unit };
          switch (field.shape) {
            case 'web': draw.webSlice(stand, held, universe, at, fits); break;
            case 'disc': draw.slice(stand, held, 1000 / at.unitPc, part === 'across', sideStep, fits); break;
            case 'space': draw.spaceSlice(stand, held, sideStep, fits); break;
            case 'orbit': case 'belt': draw.lines(stand, held); break;
            case 'region': draw.marks(stand, held, 1000 / at.unitPc, nth); break;
            case 'globe': draw.face(stand, held, (node as Body).body.sphere.radiusM, sideStep, fits); break;
            default: {
              const line = lines.get(node.address) ?? 0;
              draw.beside(stand, held, line, node.kind === 'body' ? node.body.sphere.radiusM : 0);
              lines.set(node.address, line + 1);
            }
          }
        }
      }
    }
    if (ground.length) for (const node of this.patchNodes) {
      const [first, second] = ground, high = height && second ? this.queue.page(this.slot(second, node, ''))?.page : undefined;
      const page = this.queue.page(this.slot(first!, node, ''))?.page;
      const stand: draw.Stand = { scene: out, frame: node.scene, centre: [0, 0, 0], scale: scales.get(first!.id)!, pointer, name: first!.name, unit: first!.unit };
      draw.patch(stand, out, node.scene, node.points, node.level, page, high && { page: high, scale: scales.get(second!.id)! });
    }
    pointer.draw(out);
  }

  private stand(out: FlatScene, node: Node): { frame: number; centre: Vec3 } {
    if (node.kind !== 'body') return { frame: node.kind === 'galaxy' ? out.space(node.at) : node.scene, centre: [0, 0, 0] };
    const { own, system, sphere } = node.body;
    return own ? { frame: out.space(own), centre: [0, 0, 0] } : { frame: out.space(system), centre: [...sphere.position] };
  }

  private legend(scales: Map<string, FieldScale>, notes: Map<string, string>, shown: readonly Chosen[]) {
    const { list, layout } = this.choice!, seen = new Map<string, number>(), height = layout === 'height';
    for (const field of list) {
      const scale = scales.get(field.id), at = scale?.depthBar === undefined ? '' : ' at ' + say(scale.depthBar) + ' bar';
      const title = field.name + (field.unit ? ' (' + field.unit + ')' : '') + at, nth = seen.get(field.shape) ?? 0;
      if (!field.why) seen.set(field.shape, nth + 1);
      const ground = field.shape === 'ground';
      const role = field.why ? '' : ground && nth > (height ? 1 : 0) ? 'not drawn: the ground takes one field as colour' + (height ? ' and one as height' : '') :
        height && nth === 1 ? 'height' : '';
      const line: Entry[] = [{ text: title }], note = field.why ? 'not in yet: ' + field.why : role && role !== 'height' ? role : notes.get(field.id);
      if (note) line.push({ text: note, grey: true });
      else if (!scale || scale.empty) line.push({ text: this.queue.waiting && shown.length ? 'coming' : 'no value here', grey: true });
      else {
        const ends: [string, number | string][] = scale.labels.length ? scale.labels.slice(0, MOST_NAMED).map(l => [l, l]) : [['low ' + say(scale.low), scale.low], ['high ' + say(scale.high), scale.high]];
        if (role) line.push({ text: role });
        for (const [text, value] of ends) line.push({ text, colour: scale.colour(value) });
      }
      this.lines.push(line);
    }
  }

  private write(out: FlatScene) {
    let y = 12, widest = 0;
    for (const line of this.lines) {
      let x = 12;
      for (const { text, colour, grey } of line) {
        if (colour !== undefined) {
          draw.swatch(out, x + 5, y + 6, colour);
          x += 14;
        }
        out.text(SCREEN, [0, 0, 0], text, grey ? 0xffa0a0a0 : 0xffffffff, x, y);
        widest = Math.max(widest, x + out.textWidth(text));
        x += out.textWidth(text) + 10;
      }
      y += ROW;
    }
    draw.backing(out, widest, y - 8);
  }
}
