import { add, len, sub } from '../../core/math/vec';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../core/result';
import { systemMarkPx } from '../../engine/render/level/system';
import type { Answer, AnswerFault } from '../../universe/address/faces';
import { WITHIN, type PlaceKey } from '../../universe/address/place-key';
import type { Lens, Stand } from './camera';
import type { MapMark, MapPath } from './gives';

export interface Region { readonly centreM: Vec3; readonly radiusM: number }

export interface PlaceNode {
  readonly address: PlaceKey;
  readonly name: string;
  readonly kind: string;
  readonly brightness: number;
  readonly atM: Vec3;
  readonly radiusM: number;
  readonly reachM: number;
  readonly axes?: Stand;
  readonly regional?: boolean;
  frame?(): Promise<Answer<{ readonly reachM: number; readonly axes: Stand }>>;
  open?(region: Region): Promise<Answer<Inside>>;
  child?(address: PlaceKey): Promise<Answer<PlaceNode>>;
}

export interface Inside {
  readonly nodes: readonly PlaceNode[];
  readonly paths: readonly MapPath[];
  readonly missing: readonly AnswerFault[];
}

export interface Seen {
  readonly marks: readonly MapMark[];
  readonly paths: readonly MapPath[];
  readonly missing: readonly AnswerFault[];
  readonly coming: readonly string[];
}

// source: charts.ts, a system opens once there is room for five mark widths beside a mark
const OPEN_PX = 6 * systemMarkPx;
const CANDIDATES_A_MARK = 4;

function regionKey({ centreM, radiusM }: Region): { key: string; region: Region } {
  const wide = Math.pow(2, Math.ceil(Math.log2(radiusM))), step = wide / 2;
  const centre = centreM.map(x => Math.round(x / step) * step) as Vec3;
  return { key: centre.join(',') + ':' + wide, region: { centreM: centre, radiusM: wide } };
}

export class PlaceTree {
  private readonly loads = new Map<string, { done?: Answer<Inside>; readonly pending: Promise<void> }>();
  private readonly latest = new Map<PlaceKey, Inside>();
  private readonly children = new Map<PlaceKey, Answer<PlaceNode>>();

  constructor(readonly root: PlaceNode) {}

  async chain(addresses: readonly PlaceKey[]): Promise<Answer<readonly PlaceNode[]>> {
    const chain = [this.root];
    for (const address of addresses) {
      const parent = chain.at(-1)!;
      let found = this.children.get(address);
      if (!found) {
        found = parent.child ? await parent.child(address) : failed({ kind: 'nothing-there', address, what: 'a place inside ' + parent.name });
        if (found.ok) this.children.set(address, found);
      }
      if (!found.ok) return found;
      chain.push(found.value);
    }
    return succeeded(chain);
  }

  private inside(node: PlaceNode, region: Region, coming: string[]): Inside | undefined {
    if (!node.open) return;
    const asked = node.regional ? regionKey(region) : { key: '', region };
    const key = node.address + '|' + asked.key;
    let load = this.loads.get(key);
    if (!load) {
      const made: { done?: Answer<Inside>; readonly pending: Promise<void> } = {
        pending: node.open(asked.region).then(answer => {
          made.done = answer;
          if (answer.ok) this.latest.set(node.address, answer.value);
        }),
      };
      this.loads.set(key, load = made);
    }
    if (!load.done) coming.push(node.name);
    else if (load.done.ok) this.latest.set(node.address, load.done.value);
    else return { nodes: [], paths: [], missing: [load.done.error] };
    return this.latest.get(node.address);
  }

  async settle(): Promise<void> {
    await Promise.all([...this.loads.values()].map(load => load.pending));
  }

  see(chain: readonly PlaceNode[], lens: Lens, centreM: Vec3, spanM: number, most: number): Seen {
    const marks: MapMark[] = [], paths: MapPath[] = [], missing: AnswerFault[] = [], coming: string[] = [];
    const focused = chain.at(-1)!.address, focus = chain.length - 1, origins: Vec3[] = [[0, 0, 0]];
    for (let i = focus; i > 0; i--) origins.unshift(sub(origins[0]!, chain[i]!.atM));
    const onChain = new Set(chain.map(node => node.address));
    const queue = chain.map((node, i) => ({ node, atM: origins[i]!, size: Infinity }));
    const seen = new Set<PlaceKey>(onChain);
    const mark = (node: PlaceNode, atM: Vec3) => {
      const p = lens.see(atM);
      if (!p) return;
      const [xPx, yPx, depthM] = p;
      if (xPx < 0 || yPx < 0 || xPx > lens.widthPx || yPx > lens.heightPx) return;
      const radiusPx = Math.max(systemMarkPx / 2, node.radiusM * lens.focalPx / depthM);
      marks.push({ address: node.address, name: node.name, kind: node.kind, brightness: node.brightness, positionM: atM, xPx, yPx, depthM, radiusPx });
    };
    for (let i = 1; i < chain.length; i++) mark(chain[i]!, origins[i]!);
    while (queue.length && marks.length < CANDIDATES_A_MARK * most) {
      let next = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i]!.size > queue[next]!.size) next = i;
      const { node, atM } = queue.splice(next, 1)[0]!;
      const region = { centreM: sub(centreM, atM), radiusM: Math.min(node.reachM, spanM) };
      const inside = this.inside(node, region, coming);
      if (!inside) continue;
      missing.push(...inside.missing);
      for (const path of inside.paths) paths.push({ address: path.address, pointsM: path.pointsM.map(p => add(p, atM)) });
      for (const child of inside.nodes) {
        const childAt = add(atM, child.atM);
        if (seen.has(child.address)) continue;
        seen.add(child.address);
        mark(child, childAt);
        if (!child.open) continue;
        const depthM = len(sub(childAt, lens.eyeM));
        const size = child.reachM * lens.focalPx / Math.max(depthM, child.reachM);
        const p = lens.see(childAt);
        const near = depthM < child.reachM || p && p[0] >= -size && p[1] >= -size && p[0] <= lens.widthPx + size && p[1] <= lens.heightPx + size;
        if (near && size >= OPEN_PX) queue.push({ node: child, atM: childAt, size });
      }
    }
    const within = ({ address }: MapMark) => Number(!focused || address === focused || address.startsWith(focused + WITHIN) || address.startsWith(focused + '#'));
    marks.sort((a, b) => within(b) - within(a) || b.radiusPx - a.radiusPx || b.brightness - a.brightness || a.depthM - b.depthM || (a.address < b.address ? -1 : 1));
    return { marks: marks.slice(0, most), paths, missing, coming: [...new Set(coming)] };
  }
}

export function pickMark(marks: readonly MapMark[], xPx: number, yPx: number): MapMark | null {
  if (!Number.isFinite(xPx) || !Number.isFinite(yPx)) return null;
  let picked: MapMark | null = null, best = Infinity;
  for (const mark of marks) {
    const distance = Math.hypot(mark.xPx - xPx, mark.yPx - yPx);
    if (distance > mark.radiusPx || distance >= best) continue;
    picked = mark;
    best = distance;
  }
  return picked;
}
