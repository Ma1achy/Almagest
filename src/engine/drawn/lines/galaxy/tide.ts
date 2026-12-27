/**
 * Lines of galaxies that stand in a scene or pull at each other. The first engine drew each disc's lines and then sent them through its tide (kernels/tide.ts): a stroke thins as it is stretched
 * and is torn where it would be longer than 1.8 times itself. That law is here; the tide is ours (makers/galaxy/scene/deformation.ts), the same that carries the light and the dots.
 */
import { buildGalaxyScene } from '../../../../makers/galaxy/scene/galaxy-spec';
import { mapPoint, newMapSample, type DeformationMap } from '../../../../makers/galaxy/scene/deformation';
import type { GalaxyStructureContext } from '../../../../makers/galaxy/subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../../../makers/galaxy/types';
import { vtPlace, type VtPlace } from '../../../../makers/galaxy/scene/placement';
import type { Vec3 } from '../curves';
import { carried } from './placed';
import { firstScene, type FirstScene, type FirstSheets, type Ribbon } from './scene';

export const TEAR = 1.8;
/** How much of its width a stroke keeps at a stretch: all up to 1.05, a sixth of it at the tear. */
export function stretchThin(r: number): number { const x = Math.min(Math.max((r - 1.05) / (TEAR - 1.05), 0), 1); return 1 - .85 * x * x * (3 - 2 * x); }

/** A stroke sent through a map: whole runs of it between tears, each piece as wide as its stretch leaves it. */
export function torn(s: Ribbon, at: (p: Vec3) => Vec3, scale: number): Ribbon[] {
  const n = s.at.length / 3, from = (i: number): Vec3 => [s.at[3 * i]!, s.at[3 * i + 1]!, s.at[3 * i + 2]!], old = Array.from({ length: n }, (_, i) => from(i)), now = old.map(at), far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), out: Ribbon[] = [];
  let run: Vec3[] = [], thin: number[] = [], start = 0; const end = (i: number) => { if (run.length > 3) out.push({ ...s, id: s.id + 7919 * start >>> 0, at: Float32Array.from(run.flat()), thin: Float32Array.from(thin), a: s.a }); run = []; thin = []; start = i; };
  for (let i = 0; i < n; i++) { const r = i ? far(now[i]!, now[i - 1]!) / Math.max(scale * far(old[i]!, old[i - 1]!), 1e-9) : 1; if (r > TEAR) end(i); run.push(now[i]!); const w = stretchThin(r); if (thin.length === 1) thin[0] = w; thin.push(w); }
  end(n); return out;
}

/** World place of a point of a disc that is only set down, tilted and turned (placement.ts, the other way round). */
export const setDown = (q: VtPlace) => ([x, y, z]: Vec3): Vec3 => { const R = q.rotation; return [0, 1, 2].map(c => q.centre[c]! + q.scale * (R[c]! * x + R[c + 3]! * y + R[c + 6]! * z)) as Vec3; };

/**
 * All galaxies of a scene. `whole`: the tide leaves each disc whole and carries only what is young along the tails, as the accepted look has it. Then the lines lie on the whole disc, and an
 * arm's long stroke comes a second time where the tide has taken it out of the disc: that is the tail.
 */
export function sceneLines(params: ProceduralGalaxyParams, discs: readonly GalaxyStructureContext[], sheets: FirstSheets, whole: boolean): FirstScene {
  const all: FirstScene = { placed: { pens: [], stamps: [] }, ribbons: [], hatches: [], gaps: { points: [], reach: 0, share: 0, lines: [], width: 0, often: 0 } };
  buildGalaxyScene(params).galaxies.forEach(({ map }, g) => {
    const ctx = discs[g]; if (!ctx) return; const f = firstScene(ctx, sheets), place = vtPlace(map), rest = setDown(place), sample = newMapSample(), tide = (p: Vec3): Vec3 => [...mapPoint(map as DeformationMap, p, false, sample).x], tidal = map?.kind === 'tidal', at = tidal && !whole ? tide : rest;
    const o = rest([0, 0, 0]); all.ribbons.push(...f.ribbons.flatMap(s => torn(s.limb ? { ...s, limb: { ...s.limb, pts: s.limb.pts.map(p => rest(p).map((v, c) => v - o[c]!) as Vec3) } } : s, at, place.scale)));
    if (tidal && whole) for (const s of f.ribbons) if (s.role === 'arm' || s.role === 'arm-piece') { const edge = 1.1 * Math.max(...ctx.arms.map(a => a.rMax)) * place.scale; let gone: Vec3[] = [];
      // Only neighbours along the stroke are one tail: two pieces taken out apart must not be joined by a straight line.
      const tail = () => { if (gone.length > 3) all.ribbons.push(...torn({ ...s, role: 'tail', w: 1.3 * s.w, at: Float32Array.from(gone.flat()) }, tide, place.scale)); gone = []; };
      for (let i = 0; i < s.at.length; i += 3) { const p: Vec3 = [s.at[i]!, s.at[i + 1]!, s.at[i + 2]!], q = tide(p); if (Math.hypot(q[0] - place.centre[0], q[1] - place.centre[1], q[2] - place.centre[2]) > edge) gone.push(p); else tail(); } tail(); }
    const p = carried(f.placed, at, rest, place.scale, TEAR); all.placed.pens.push(...p.pens); all.placed.stamps.push(...p.stamps);
    // A hatch is short: it is set down as it is, or left out where the tide tears its lane.
    for (const h of f.hatches) { const a = at(h.a), b = at(h.b), r = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / Math.max(place.scale * Math.hypot(h.a[0] - h.b[0], h.a[1] - h.b[1], h.a[2] - h.b[2]), 1e-9); if (r <= TEAR) all.hatches.push({ ...h, a, b, len: h.len * place.scale, offN: h.offN * place.scale, offF: h.offF * place.scale }); }
  });
  return all;
}
