import { faceOf } from '../../core/cube';
import { universeFrame, type Vec3 } from '../../core/frames';
import type { BareRequest } from '../../engine/bare-choice';
import type { BodyScene } from '../../engine/body/scene';
import { SCREEN, type FlatScene } from '../../engine/flat-scene';
import type { GroundBody } from '../../engine/level-system';
import type { Cell, Eye, World, WorldLevel } from '../../engine/world-level';
import type { Jobs } from '../../engine/jobs';
import type { FieldChoice } from '../../makers/galaxy/types';
import type { FieldAddress } from '../../search/field-site';
import type { FieldView } from '../../search/field-page';
import { addressOf } from '../galaxy-scene';
import type { AskField } from './field-ask';
import { FieldQueue, type Want } from './field-queue';
import { FieldScale, say } from './field-scale';
import { FieldPointer } from './field-pointer';
import * as draw from './field-draw';
import type { PatchView } from './ground';

type Chosen = FieldChoice['list'][number];
interface Galaxy { kind: 'galaxy'; address: string; radiusPx: number }
interface Body { kind: 'body'; address: string; body: GroundBody; radiusPx: number }
interface Ground { kind: 'patch'; address: string; frame: string; scene: number; points: Vec3[]; level: number; face: number; i: number; j: number; widthPx: number }
type Node = Galaxy | Body | Ground;

// source: a cell of a field stays wide enough to read its colour
const CELL_PX = 8;
// source: nodes a side; each step of 2^k + 1 keeps the nodes of the one before (field-page.ts allows 65)
const LADDERS: Record<string, readonly number[]> = { web: [5, 17, 65], disc: [5, 17, 65], space: [5, 17, 65], globe: [5, 17, 33], ground: [5], orbit: [33], belt: [33] };
// source: reads well for the web round a galaxy (bench, 26 Dec 2026, seed 1)
const WEB_HALF_MPC = 100;
// source: seven disc scale lengths, a scale length being 0.55 scene units (makers/galaxy/scene/units.ts)
const DISC_HALF_UNITS = 7 * .55;
const WHOLE_SYSTEM = ['system', 'space', 'belt'];
const ROW = 16;

/** The chosen fields of the register, each drawn on the nodes of the world that its shape belongs to. A view that is off does nothing. */
export class FieldViews {
  private readonly queue: FieldQueue;
  private data?: BareRequest;
  private system?: BodyScene | null;
  private nodes = new Map<string, Node>();
  private patchNodes: Ground[] = [];

  constructor(jobs: () => Pick<Jobs, 'request'>, ask: AskField, wake: () => void) {
    this.queue = new FieldQueue(jobs, ask, wake);
  }

  get waiting() { return this.queue.waiting; }
  private get choice() { return this.data?.debug.fields; }

  /** Before a choice of what is drawn. */
  begin(data: BareRequest, system: BodyScene | null) {
    this.data = data;
    this.system = system;
    this.nodes = new Map();
    this.patchNodes = [];
    if (!data.debug.fields) this.queue.want([]);
  }

  /** The same world, telling which nodes it went through, open or not. */
  hang(world: World): World {
    if (!this.choice) return world;
    const levels: Record<string, WorldLevel<Cell>> = { ...world.levels };
    for (const name of ['galaxy', 'systems']) {
      const level = levels[name];
      if (!level) continue;
      levels[name] = {
        ...level,
        here: (parent, eye) => {
          const items = [...level.here(parent, eye)];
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

  private note(level: string, of: WorldLevel<Cell>, item: Cell, eye: Eye) {
    const { radiusM, distanceM } = of.size(item, eye), radiusPx = eye.focalPx * radiusM / Math.max(distanceM, radiusM / 100, 1);
    if (level === 'galaxy') this.nodes.set(item.address, { kind: 'galaxy', address: item.address, radiusPx });
    else if (!(item as GroundBody).ring) this.nodes.set(item.address, { kind: 'body', address: item.address, body: item as GroundBody, radiusPx });
  }

  /** Takes the ground's patches in place of the ground's own drawing while a field of the ground is shown. */
  get patches(): PatchView | undefined {
    if (!this.choice?.list.some(f => f.shape === 'ground' && !f.why)) return;
    return { add: (scene, points, level, _page, squares) => {
      const middle = points[(points.length - 1) / 2]!, { face, u, v } = faceOf(middle.map(x => x / Math.hypot(...middle)) as Vec3);
      const side = 2 ** level, cell = (x: number) => Math.min(side - 1, Math.floor((x + 1) * side / 2));
      this.patchNodes.push({ kind: 'patch', address: '', frame: '', scene, points, level, face, i: cell(u), j: cell(v),
        widthPx: Math.sqrt(squares.reduce((a, b) => a + b, 0)) });
    } };
  }

  private bodies() { return [...this.nodes.values()].filter((n): n is Body => n.kind === 'body'); }

  /** Which nodes a field of this shape hangs on. */
  private targets(shape: string): Node[] {
    const all = [...this.nodes.values()];
    if (shape === 'epoch' || shape === 'web' || shape === 'halo' || shape === 'disc' || shape === 'region') return all.filter(n => n.kind === 'galaxy');
    const bodies = this.bodies(), suns = bodies.filter(n => n.body.sphere.albedo === undefined);
    if (WHOLE_SYSTEM.includes(shape)) return suns.slice(0, 1);
    if (shape === 'sun') return suns;
    if (shape === 'ground') return this.patchNodes;
    const worlds = bodies.filter(n => n.body.sphere.albedo !== undefined);
    return shape === 'globe' ? worlds.filter(n => n.body.sphere.land) : worlds;
  }

  /** The register's address of a node, or why it has none. */
  private where(node: Node): FieldAddress | string {
    const { data } = this, seed = data!.seed ?? 1, ticks = String(data!.time);
    let galaxy;
    try { galaxy = addressOf(node.kind === 'galaxy' ? node.address : data!.address); }
    catch { return 'not in yet for a galaxy that is not in the catalogue'; }
    if (node.kind === 'galaxy') return { seed, ticks, galaxy };
    const star = this.system?.of;
    if (!star) return 'not in yet for a system without a star of the galaxy';
    const at = { seed, ticks, galaxy, star };
    if (node.kind === 'patch') {
      const body = this.bodies().find(b => b.body.own?.id === node.frame);
      return body ? { ...at, body: body.body.sphere.id } : 'not in yet: no body for this ground';
    }
    const { sphere } = node.body;
    return sphere.albedo === undefined ? { ...at, sun: sphere.id } : { ...at, body: sphere.id };
  }

  private views(field: Chosen, node: Node, side: number): { part: string; view: FieldView }[] {
    const { scene } = this.data!.frames;
    switch (field.shape) {
      case 'web': {
        const centre = scene.cell.map((c, i) => c + scene.offset[i]! / scene.parent!.cellSize!) as Vec3;
        return [{ part: '', view: { side, halfMpc: WEB_HALF_MPC, centre: { webMpc: centre } } }];
      }
      case 'disc': {
        const halfKpc = DISC_HALF_UNITS * scene.unitPc / 1000, plane = { side, halfKpc };
        return this.choice!.layout === 'height' ? [{ part: '', view: plane }] : [{ part: '', view: plane }, { part: 'across', view: { ...plane, edge: true } }];
      }
      case 'space': return [{ part: '', view: { side, halfM: this.reachM(), centre: { systemM: [0, 0, 0] } } }];
      case 'globe': return [0, 1, 2, 3, 4, 5].map(face => ({ part: 'face' + face, view: { side, face } }));
      case 'ground': {
        const n = node as Ground, width = 2 / 2 ** n.level;
        return [{ part: '', view: { side, face: n.face, u: -1 + (n.i + .5) * width, v: -1 + (n.j + .5) * width, halfFace: width / 2, centre: { groundLevel: n.level } } }];
      }
      default: return [{ part: '', view: { side } }];
    }
  }

  // source: 1.6 times the farthest body reads well (bench, 26 Dec 2026), at least round 1 au
  private reachM() { return 1.6 * Math.max(1.5e11, ...this.bodies().map(b => Math.hypot(...b.body.sphere.position))); }

  private nodePx(field: Chosen, node: Node) {
    if (node.kind === 'patch') return node.widthPx / 2;
    if (field.shape === 'web') return node.radiusPx * WEB_HALF_MPC * 1000 / (this.data!.frames.scene.radius * this.data!.frames.scene.unitPc / 1000);
    if (field.shape === 'disc') return node.radiusPx * DISC_HALF_UNITS / this.data!.frames.scene.radius;
    // The slice is as wide as the system, not as the sun it hangs on.
    if (field.shape === 'space' && node.kind === 'body') return node.radiusPx * this.reachM() / node.body.sphere.radiusM;
    return node.radiusPx;
  }

  private slot(field: Chosen, node: Node, part: string) {
    const name = node.kind === 'patch' ? [node.frame, node.level, node.face, node.i, node.j].join('/') : node.address;
    return [field.id, name, part].join('|');
  }

  /** After the world's rows: draws what has come, asks for what is finer or missing, and writes the legend. */
  draw(out: FlatScene) {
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
          // The next step of the ladder once this one is here, while its cells are still wider than a few pixels.
          let step = held ? ladder.indexOf(held.side) : 0;
          if (held && held.ticks === String(data.time) && step + 1 < ladder.length && 2 * px / (held.side - 1) > CELL_PX) step++;
          const view = this.views(field, node, ladder[step]!).find(v => v.part === part)!.view;
          wants.push({ slot, side: ladder[step]!, errorPx: 2 * px / (ladder[step]! - 1), request: { address, field: field.id, view } });
        }
      }
    }
    this.queue.want(wants);
    this.paint(out, fields, nodes, scales);
    this.legend(out, scales, notes, fields);
  }

  private paint(out: FlatScene, fields: readonly Chosen[], nodes: Map<string, Node[]>, scales: Map<string, FieldScale>) {
    const data = this.data!, { frames } = data, height = data.debug.fields!.layout === 'height';
    const pointer = new FieldPointer(data.camera, frames, data.time, data.debug.fields!.pointer);
    const sceneFrame = out.space(frames.scene), universe = frames.scene.parent ?? universeFrame();
    const lines = new Map<string, number>(), ordinal = new Map<string, number>();
    const ground = fields.filter(f => f.shape === 'ground');
    for (const field of fields) {
      const nth = ordinal.get(field.shape) ?? 0;
      ordinal.set(field.shape, nth + 1);
      // Of two fields of one shape in the height layout the second lifts the first and has no colours of its own.
      if (height && nth === 1 && field.shape !== 'ground') continue;
      const second = height && nth === 0 ? fields.filter(f => f.shape === field.shape)[1] : undefined;
      const sideStep = height ? Math.max(0, nth - 1) : nth;
      for (const node of nodes.get(field.id)!) {
        if (field.shape === 'ground') break;
        const place = this.stand(out, node, sceneFrame);
        for (const { part } of this.views(field, node, 2)) {
          const held = this.queue.page(this.slot(field, node, part))?.page;
          if (!held) continue;
          const high = second && this.queue.page(this.slot(second, node, part))?.page;
          const raise = high && { page: high, scale: scales.get(second.id)! };
          const fits = raise && raise.page.side === held.side ? raise : undefined;
          const stand: draw.Stand = { scene: out, ...place, scale: scales.get(field.id)!, pointer, name: field.name, unit: field.unit };
          switch (field.shape) {
            case 'web': draw.webSlice(stand, held, universe, frames.scene, fits); break;
            case 'disc': draw.slice(stand, held, 1000 / frames.scene.unitPc, part === 'across', sideStep, fits); break;
            case 'space': draw.spaceSlice(stand, held, sideStep, fits); break;
            case 'orbit': case 'belt': draw.lines(stand, held); break;
            case 'region': draw.marks(stand, held, 1000 / frames.scene.unitPc, nth); break;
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

  private stand(out: FlatScene, node: Node, sceneFrame: number): { frame: number; centre: Vec3 } {
    if (node.kind !== 'body') return { frame: sceneFrame, centre: [0, 0, 0] };
    const { own, system, sphere } = node.body;
    return own ? { frame: out.space(own), centre: [0, 0, 0] } : { frame: out.space(system), centre: [...sphere.position] };
  }

  private legend(out: FlatScene, scales: Map<string, FieldScale>, notes: Map<string, string>, shown: readonly Chosen[]) {
    const { list, layout } = this.choice!, seen = new Map<string, number>(), height = layout === 'height';
    let y = 12, widest = 0;
    const write = (text: string, colour = 0xffffffff, x = 12) => {
      out.text(SCREEN, [0, 0, 0], text, colour, x, y);
      widest = Math.max(widest, x + out.textWidth(text));
      return x + out.textWidth(text) + 10;
    };
    for (const field of list) {
      const title = field.name + (field.unit ? ' (' + field.unit + ')' : ''), nth = seen.get(field.shape) ?? 0;
      if (!field.why) seen.set(field.shape, nth + 1);
      const ground = field.shape === 'ground';
      const role = field.why ? '' : ground && nth > (height ? 1 : 0) ? 'not drawn: the ground takes one field as colour' + (height ? ' and one as height' : '') :
        height && nth === 1 ? 'height' : '';
      let x = write(title);
      const scale = scales.get(field.id), note = field.why ? 'not in yet: ' + field.why : role && role !== 'height' ? role : notes.get(field.id);
      if (note) write(note, 0xffa0a0a0, x);
      else if (!scale || scale.empty) write(this.queue.waiting && shown.length ? 'coming' : 'no value here', 0xffa0a0a0, x);
      else {
        const ends: [string, number | string][] = scale.labels.length ? scale.labels.slice(0, 6).map(l => [l, l]) : [['low ' + say(scale.low), scale.low], ['high ' + say(scale.high), scale.high]];
        if (role) x = write(role, 0xffffffff, x);
        for (const [text, value] of ends) {
          draw.swatch(out, x + 5, y + 6, scale.colour(value));
          x = write(text, 0xffffffff, x + 14);
        }
      }
      y += ROW;
    }
    draw.backing(out, widest, y - 8);
  }
}
