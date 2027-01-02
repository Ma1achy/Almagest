import { cameraFocalPx, cameraPlace, type CameraState } from '../camera/flight/state';
import { type FlightFrames } from '../../../core/physics/frames/flight';
import { convert, UNIVERSE_CELL_PC, type Vec3 } from '../../../core/physics/frames/coordinates';
import { viewAxes } from '../camera/flight/view-axes';
import { DEEPEST } from '../../../universe/catalogue/hosts';
import type { FlatSpace } from '../debug-picture/scene';
import { flatBox } from '../debug-picture/cells';
import { webMarkAddress } from '../web/mark-address';
import { mpcToMetres } from '../../simulate/web/entries';
import { STANDS_SLOT, type WebCell, type WebNode, type WebTree } from '../web/tree';
import type { Cell, Eye, WorldLevel } from './world';

export interface WebDraw {
  spans?: Uint32Array<ArrayBuffer>;
  words?: Uint32Array<ArrayBuffer>;
  drawn: Uint32Array<ArrayBuffer>;
    anew?: boolean;
  growsUntilS?: number;
}

export interface WebSelection {
  drawnMarks: number;
  catalogue?: boolean;
  seaCells?: { tile: import('../web/sea').SeaTile; octants: readonly number[] }[];
  standsFor: number;
  chosenCells: WebCell[];
  levels: Record<number, number>;
  update?: WebDraw;
  growsUntilS?: number;
  stands?: { slot: number; words: Uint32Array; count: number; number: number }[];
  finish?: () => WebDraw | undefined;
}

interface Plane {
  nx: number; ny: number; nz: number;
  ax: number; ay: number; az: number;
}

export interface Frustum {
  eyeMpc: Vec3;
  planes: readonly Plane[];
}

function makePlane(nx: number, ny: number, nz: number): Plane {
  const len = Math.hypot(nx, ny, nz) || 1;
  const ux = nx / len, uy = ny / len, uz = nz / len;
  return { nx: ux, ny: uy, nz: uz, ax: Math.abs(ux), ay: Math.abs(uy), az: Math.abs(uz) };
}

export interface WebView extends Frustum { right: Vec3; down: Vec3; back: Vec3; tx: number; ty: number }

// source: OURS, a cut stands while the eye has moved a twentieth of the way to its nearest cell
const MOVES = 0.05;
// source: OURS, an eye that moves or turns takes 3 degrees more on every side
const TURNS = 3 * Math.PI / 180;
const STILL = 1e-9;

export function webFrustum(camera: CameraState, frames: FlightFrames, space: FlatSpace, originCell: Vec3): WebView {
  const focalPx = cameraFocalPx(camera);
  let frame = space.frame;
  if (frame.id !== frames.scene.id) {
    for (const known of frames.known) if (known.id === frame.id) { frame = known; break; }
  }
  const place = convert(cameraPlace(camera, frames), frame);
  const axes = viewAxes(camera, frames, frame);
  const cellMpc = (frame.cellSize * frame.unitPc) / UNIVERSE_CELL_PC;
  const unitMpc = frame.unitPc / UNIVERSE_CELL_PC;
  const eyeMpc: Vec3 = [
    (place.cell[0] - originCell[0]) * cellMpc + place.offset[0] * unitMpc,
    (place.cell[1] - originCell[1]) * cellMpc + place.offset[1] * unitMpc,
    (place.cell[2] - originCell[2]) * cellMpc + place.offset[2] * unitMpc,
  ];
  const right: Vec3 = [axes[0]![0]!, axes[0]![1]!, axes[0]![2]!];
  const down: Vec3 = [axes[1]![0]!, axes[1]![1]!, axes[1]![2]!];
  const back: Vec3 = [axes[2]![0]!, axes[2]![1]!, axes[2]![2]!];
  // source: 4 px screen margin so a 3.2 px mark whose centre just leaves the edge is not clipped early
  return cone({ eyeMpc, right, down, back, tx: (0.5 * camera.width + 4) / focalPx, ty: (0.5 * camera.height + 4) / focalPx });
}

function cone(view: Omit<WebView, 'planes'>): WebView {
  const { right, down, back, tx, ty } = view, fx = -back[0], fy = -back[1], fz = -back[2];
  const planes: Plane[] = [
    makePlane(fx, fy, fz),
    makePlane(tx * fx + right[0], tx * fy + right[1], tx * fz + right[2]),
    makePlane(tx * fx - right[0], tx * fy - right[1], tx * fz - right[2]),
    makePlane(ty * fx + down[0], ty * fy + down[1], ty * fz + down[2]),
    makePlane(ty * fx - down[0], ty * fy - down[1], ty * fz - down[2]),
  ];
  return { ...view, planes };
}

const wider = <T extends Omit<WebView, 'planes'>>(view: T, rad: number): T =>
  ({ ...view, tx: Math.tan(Math.atan(view.tx) + rad), ty: Math.tan(Math.atan(view.ty) + rad) });

function within({ right, down, back, tx, ty }: WebView, { planes }: WebView) {
  for (const u of [-tx, tx]) for (const v of [-ty, ty]) {
    const x = u * right[0] + v * down[0] - back[0], y = u * right[1] + v * down[1] - back[1], z = u * right[2] + v * down[2] - back[2];
    for (const { nx, ny, nz } of planes) if (x * nx + y * ny + z * nz < -1e-9) return false;
  }
  return true;
}

function nearestTo(node: WebNode, eyeMpc: Vec3) {
  return Math.hypot(Math.max(0, node.loX - eyeMpc[0], eyeMpc[0] - node.hiX), Math.max(0, node.loY - eyeMpc[1], eyeMpc[1] - node.hiY),
    Math.max(0, node.loZ - eyeMpc[2], eyeMpc[2] - node.hiZ));
}

const NONE: readonly WebCell[] = [];
const NONE_BRANCH: readonly string[] = [];
const WEB_BRANCH: readonly string[] = ['web'];
const GALAXY_BRANCH: readonly string[] = ['web', 'galaxies'];
const sharedExtent = { distanceM: 0, radiusM: 0, errorM: 0 };

export type Box = Pick<WebNode, 'midX' | 'midY' | 'midZ' | 'halfX' | 'halfY' | 'halfZ'> & { readonly reachMpc?: number };
export function classifyFrustum(node: Box, { eyeMpc, planes }: Frustum): -1 | 1 | 2 {
  const dx = node.midX - eyeMpc[0], dy = node.midY - eyeMpc[1], dz = node.midZ - eyeMpc[2];
  let state: 1 | 2 = 2;
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i]!;
    const dist = dx * p.nx + dy * p.ny + dz * p.nz;
    const extent = node.halfX * p.ax + node.halfY * p.ay + node.halfZ * p.az + (node.reachMpc ?? 0);
    if (dist + extent < 0) return -1;
    if (dist - extent < 0) state = 1;
  }
  return state;
}

interface WebLevelOptions {
  tree: WebTree;
  space: FlatSpace;
  camera: CameraState;
  selection: WebSelection;
  sent?: Set<number>;
  maxDelivery?: number;
    opensM?: (haloMassSun: number) => number;
}

export function emptyWebSelection(): WebSelection {
  return { drawnMarks: 0, standsFor: 0, chosenCells: [], levels: {} };
}

class WebWorldLevel implements WorldLevel<WebCell, Cell> {
  readonly steady = true as const;
  private readonly tree: WebTree;
  private readonly space: FlatSpace;
  private readonly camera: CameraState;
  private readonly selection: WebSelection;
  private readonly sent?: Set<number>;
  private readonly sentMask?: Uint8Array;
  private readonly anew: boolean;
  private readonly maxDelivery: number;
  private readonly opensM?: WebLevelOptions['opensM'];
  private readonly stamp: number;
  private readonly visStamp: Int32Array;
  private readonly visState: Int8Array;
  private readonly scratchOut: WebCell[] = [];
  private readonly singleOut: WebCell[] = [undefined!];
  private readonly newSpans: number[] = [];
  private readonly newChunks: Uint32Array[] = [];
  private newWordCount = 0;
  private drawnBuf?: Uint32Array;
  private drawnCount = 0;
  private readonly levelCounts = new Int32Array(DEEPEST + 1);
  private cachedFrustum?: WebView;
  private readonly opened: WebCell[] = [];
  private reused = false;
  private spaceIndex = -1;

  constructor({ tree, space, camera, selection, sent, maxDelivery = Infinity, opensM }: WebLevelOptions) {
    this.opensM = opensM;
    tree.ensureBuilt();
    this.tree = tree;
    this.space = space;
    this.camera = camera;
    this.selection = selection;
    this.sent = sent;
    this.maxDelivery = maxDelivery;
    this.stamp = tree.nextVisibilityStamp();
    this.visStamp = tree.visStamp;
    this.visState = tree.visState;
    const mask = sent ? tree.sentMaskFor(sent) : undefined;
    this.anew = !!sent && tree.crowded(sent);
    this.sentMask = this.anew ? undefined : mask;
    selection.drawnMarks = 0;
    selection.standsFor = 0;
    selection.chosenCells = [];
    selection.levels = {};
    selection.update = undefined;
    selection.finish = () => this.finish();
  }

  private frustumOf(eye: Eye) {
    if (this.cachedFrustum) return this.cachedFrustum;
    const now = webFrustum(this.camera, eye.frames, this.space, this.tree.originCell), { kept } = this.tree;
    if (!kept) return this.cachedFrustum = now;
    const moved = Math.hypot(...now.eyeMpc.map((v, i) => v - kept.view.eyeMpc[i]!)) / kept.nearestMpc;
    const seen = moved <= MOVES && within(wider(now, moved), kept.view);
    this.reused = seen && kept.built === this.tree.built && kept.maxDelivery === this.maxDelivery &&
      kept.originCell.every((v, i) => v === this.tree.originCell[i]) && Math.abs(eye.focalPx / kept.focalPx - 1) < MOVES;
    return this.cachedFrustum = seen && moved < STILL ? now : cone(wider(now, TURNS));
  }

  keep(chosen: readonly WebCell[], eye: Eye) {
    const { tree, maxDelivery, opened, reused } = this;
    if (reused) return;
    const near = chosen.filter(cell => cell.marks), view = this.frustumOf(eye);
    let nearestMpc = Infinity;
    for (const { node } of near) {
      const mpc = nearestTo(node, view.eyeMpc);
      if (mpc > 0) nearestMpc = Math.min(nearestMpc, mpc);
    }
    tree.kept = { built: tree.built, originCell: [...tree.originCell], maxDelivery, focalPx: eye.focalPx, view, nearestMpc, cells: [...near, ...opened] };
  }

  private boxFit(node: WebNode, frustum: Frustum): -1 | 1 | 2 {
    const idx = node.index;
    const { visStamp, visState, stamp, maxDelivery } = this;
    if (visStamp[idx] === stamp) return visState[idx]! as -1 | 1 | 2;
    visStamp[idx] = stamp;
    if (node.firstDelivery >= maxDelivery) return visState[idx] = -1;
    const fit = classifyFrustum(node, frustum);
    if (fit < 0) return visState[idx] = -1;
    if (fit === 2 && node.lastDelivery < maxDelivery) return visState[idx] = 2;
    return visState[idx] = 1;
  }

  private meetsView(node: WebNode, frustum: Frustum): -1 | 1 | 2 {
    const fit = this.boxFit(node, frustum);
    if (fit !== 1 || !node.children.length) return fit;
    for (let i = 0; i < node.children.length; i++) {
      if (this.boxFit(node.children[i]!, frustum) > 0) return 1;
    }
    return this.visState[node.index] = -1;
  }

  private finish() {
    const { sent, newSpans, newChunks, anew, selection: { stands = [] } } = this;
    if (!sent) return undefined;
    for (const { slot, words, count } of stands) this.show(slot, count, words, !anew && sent.has(slot));
    this.tree.noteSent(sent, this.newWordCount / 12, this.selection.drawnMarks, anew);
    const mask = this.tree.sentMaskFor(sent);
    for (let i = 0; i < newSpans.length; i += 2) {
      const slot = newSpans[i]!;
      if (slot < STANDS_SLOT) {
        mask[slot] = 1;
        this.tree.noteRows(sent, slot, newChunks[i / 2]!);
      }
      sent.add(slot);
    }
    let words: Uint32Array<ArrayBuffer> | undefined;
    let spans: Uint32Array<ArrayBuffer> | undefined;
    if (this.newSpans.length) {
      spans = new Uint32Array(this.newSpans);
      words = new Uint32Array(this.newWordCount);
      let offset = 0;
      for (const chunk of newChunks) {
        words.set(chunk, offset);
        offset += chunk.length;
      }
    }
    return this.selection.update = { spans, words, drawn: this.drawnBuf?.slice(0, this.drawnCount) ?? new Uint32Array(0), ...anew && { anew }, growsUntilS: this.selection.growsUntilS };
  }

  here(parent: Cell, eye: Eye): readonly WebCell[] {
    const { tree } = this;
    if (!tree.count || this.maxDelivery <= 0) return NONE;
    const frustum = this.frustumOf(eye);
    if (!('node' in parent)) {
      if (this.reused) return tree.kept!.cells;
      const out = this.scratchOut;
      out.length = 0;
      for (let i = 0; i < tree.roots.length; i++) {
        const root = tree.roots[i]!;
        if (this.meetsView(root, frustum) > 0) out.push(tree.cellOf(root, false));
      }
      return out;
    }
    const cell = parent as WebCell;
    const { node } = cell;
    if (this.opens(cell)) { this.opened.push(cell); this.singleOut[0] = cell.marks!; return this.singleOut; }
    if (node.level === DEEPEST) {
      if (!cell.resolved && node.errorMpc > 0) {
        this.singleOut[0] = tree.cellOf(node, true);
        return this.singleOut;
      }
      return NONE;
    }
    const { visStamp, visState, stamp } = this;
    if (visStamp[node.index] === stamp && visState[node.index] === 2) {
      for (let i = 0; i < node.children.length; i++) {
        const ci = node.children[i]!.index;
        visStamp[ci] = stamp;
        visState[ci] = 2;
      }
      return tree.closedChildrenOf(node);
    }
    const out = this.scratchOut;
    out.length = 0;
    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i]!;
      if (this.meetsView(child, frustum) > 0) out.push(tree.cellOf(child, false));
    }
    return out;
  }

  private opens(cell: WebCell) { return !!this.opensM && !!cell.marks && this.tree.drawsEach(cell) && cell.node.lastDelivery < this.maxDelivery; }

  size(item: WebCell, eye: Eye) {
    const { node, resolved } = item;
    const { eyeMpc } = this.frustumOf(eye);
    // source: 1 pc minimum distance floor so a camera inside a cell has finite non-negative distance and opens it
    const distanceM = mpcToMetres(Math.max(1e-6, nearestTo(node, eyeMpc)));
    const { radiusM } = node;
    const splitLoading = node.lastDelivery >= this.maxDelivery && node.children.length > 0;
    sharedExtent.distanceM = distanceM;
    sharedExtent.radiusM = radiusM;
    sharedExtent.errorM = !item.marks ? 0 : splitLoading && !resolved ? radiusM * 1e6 : Math.max(resolved ? 0 : node.errorM, this.opensM?.(this.tree.haloMassSun[node.top[0]!]!) ?? 0);
    return sharedExtent;
  }

  children(item: WebCell, eye: Eye) {
    const { node } = item;
    if (this.opens(item)) return GALAXY_BRANCH;
    if (item.resolved || !item.marks) return NONE_BRANCH;
    if (node.level === DEEPEST) return node.errorMpc > 0 ? WEB_BRANCH : NONE_BRANCH;
    if (!node.children.length) return NONE_BRANCH;
    if (this.visStamp[node.index] === this.stamp && this.visState[node.index] === 2) return WEB_BRANCH;
    const frustum = this.frustumOf(eye);
    for (let i = 0; i < node.children.length; i++) {
      if (this.meetsView(node.children[i]!, frustum) > 0) return WEB_BRANCH;
    }
    return NONE_BRANCH;
  }

  flat(item: WebCell, _eye: Eye, out: Parameters<WorldLevel<WebCell>['flat']>[2]) {
    const { selection } = this;
    selection.chosenCells.push(item);
    selection.levels[item.level] = ++this.levelCounts[item.level]!;
    if (out.markCollection?.rows.some(({ marks }) => marks.webCells)) {
      const { loX, loY, loZ, hiX, hiY, hiZ } = item.node, unitMpc = this.tree.unitMpc;
      flatBox(out, out.space(this.space.frame, this.space.cell), [loX / unitMpc, loY / unitMpc, loZ / unitMpc], [hiX / unitMpc, hiY / unitMpc, hiZ / unitMpc], 0xffdedede);
    }
    if (!out.marksLayer('marks')) {
      selection.standsFor += item.node.moments.count;
      return;
    }
    if (this.spaceIndex < 0) this.spaceIndex = out.space(this.space.frame, this.space.cell);
    const slot = item.slot;
    const { sent, sentMask } = this;
    const alreadySent = sentMask !== undefined && sentMask[slot] === 1;
    const cached = alreadySent ? (item.resolved ? item.node.openMarks : item.node.closedMarks) : undefined;
    const built = cached?.spaceIndex === this.spaceIndex ? cached : this.tree.marksFor(item, this.spaceIndex);
    selection.drawnMarks += built.markCount;
    selection.standsFor += built.standsFor;
    out.beside?.push({ slot, level: 'web', address: item.address, words: built.words, inline: !sent, galaxy: row => webMarkAddress(this.tree, item, row) });
    if (!sent) {
      const dst = out.marks;
      const start = dst.count * dst.stride;
      dst.reserve(dst.count + built.markCount);
      const src = built.words;
      let changed = false;
      for (let i = 0; i < src.length; i++) {
        if (dst.words[start + i] !== src[i]) {
          dst.words[start + i] = src[i]!;
          changed = true;
        }
      }
      dst.count += built.markCount;
      if (changed) dst.dirty(start, start + src.length);
      return;
    }

    const had = cached === built || !this.anew && this.tree.reuseRows(sent, slot, built.words);
    this.show(slot, built.markCount, built.words, had);
  }

  private show(slot: number, count: number, words: Uint32Array, had: boolean) {
    this.drawnBuf ??= new Uint32Array(8192);
    if (this.drawnCount >= this.drawnBuf.length) {
      const grown = new Uint32Array(this.drawnBuf.length * 2);
      grown.set(this.drawnBuf);
      this.drawnBuf = grown;
    }
    this.drawnBuf[this.drawnCount++] = slot;
    if (had) return;
    this.newSpans.push(slot, count);
    this.newChunks.push(words);
    this.newWordCount += words.length;
  }
}

export function webLevel(options: WebLevelOptions): WorldLevel<WebCell, Cell> {
  return new WebWorldLevel(options);
}
