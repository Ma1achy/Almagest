// Which kinds of prim send a tile of the march to ks_prim. On the processor: the scene, its tree and its prims are the engine's own, on a made-up
// device; a ray meets a prim by the rule of ks_node_asks. Nothing is drawn. `node tools/measure/prim-share.mjs --seeds 3`
import { cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera, type CameraState } from '../../src/core/camera';
import type { ProceduralGalaxyParams } from '../../src/makers/galaxy/types';
import { findScenario } from '../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import { VT_PRIM_FLOATS, VT_HII_ROWS, VtPrimKind, VtPrimRows } from '../../src/engine/volume/layout';
import { VT_IDENTITY } from '../../src/makers/galaxy/scene/placement';
import { choosePn, PN_REACH, PN_SINGLES, pnPrims } from '../../src/kinds/nebula/pn-gpu';
import { VtTwin, type V3, type VtTwinTree } from '../../src/engine/volume/sample-twin';
import { VT_BUDGET } from '../../src/engine/volume/scene';
import { buildScene } from '../../src/engine/volume/scene-build';
import { packPrims } from '../../src/engine/volume/scene-upload';
import type { Starlight } from '../../src/engine/volume/starlight';
import { VtStore } from '../../src/engine/volume/store';
import { HII_ROW, PN_ROW } from '../../src/engine/volume/table-rows';
import { madeUpGpu } from '../../tests/unit/made-up-gpu';

const NAME = Object.fromEntries(Object.entries(VtPrimKind).map(([k, v]) => [v, k])), YOUNG_PC = 1, RM_MIN_PX = 3;
export interface PrimRow { row: number; spans: number; candidates: number; mostCandidates: number; regionTests: number; listed: Record<string, number>; met: number; most: number; shaped: number; by: Record<string, number> }
export interface View { name: string; camera: Partial<CameraState> }
export async function primShare(preset: string | ProceduralGalaxyParams, seed: number | null, views: View[], width: number, height: number, every: number, rows?: [number, number] | { only: number[] }, record?: (row: PrimRow) => void) {
  const base = typeof preset === 'string' ? findScenario(preset)!.params : preset, params = seed === null ? base : { ...base, seed }, data = generateProceduralSplats(params), { device } = madeUpGpu();
  const store = new VtStore(device, VT_BUDGET), vol = new Float32Array(256); vol[3] = params.dust; vol[26] = vol[27] = 1;
  const light = { fill: async () => ({ glow: [] }) } as unknown as Starlight;
  const built = await buildScene(device, store, light, { key: 'count', catalogue: data, galaxies: data.galaxies ?? [{ ctx: data.structureCtx, place: VT_IDENTITY }], kpcPerUnit: galaxyScale(params), vol, ism: params } as never, () => false, () => true, () => {});
  if (!built) throw Error('no scene');
  const out = [];
  for (const view of views) {
    const cam: CameraState = { ...defaultCamera(width, height), ...view.camera, width, height }, eye = cameraEye(cam) as V3, R = cameraRotationMatrix(cam), focal = cameraFocalPx(cam), pix = 2 / focal;
    // source: renderer.ts nearClip and march/ray.wgsl pixel_ray, centred sample without jitter or flows
    const nearClip = Math.max(cam.nearClip ?? 0.012, 1.5e-4);
    const direction = (x: number, y: number) => {
      const sx = (x - width / 2) / focal, sy = (y - height / 2) / focal;
      return [0, 1, 2].map(k => R[k]! * sx + R[3 + k]! * sy - R[6 + k]!) as V3;
    };
    const sc = store.show(built)!, m = sc.tree.systems;
    const locals = sc.content.map((_, i) => [0, 1, 2].map(j => m[i]![j]! * eye[0] + m[i]![j + 4]! * eye[1] + m[i]![j + 8]! * eye[2] + m[i]![j + 12]!) as V3);
    for (let f = 1; f < 40; f++) { const before = sc.tree.count; sc.content.forEach((c, i) => sc.res.select(i, c, [{ eye: locals[i]!, pix }], { frame: f })); if (sc.tree.count === before) break; }
    const live = sc.shared.pn.filter(Boolean).length; let row = PN_ROW;
    sc.prims = sc.fixed.map((p, i) => { const g = sc.shared.pn[i]; if (!g) return p; const c = pnPrims(g, choosePn(g, locals[i]!, Math.floor(PN_SINGLES / live), pix), row); row += c.rows.length / 4; return [...p, ...c.prims]; });
    const P = packPrims(sc, []), kinds = new Uint32Array(P.buffer), T = sc.tables, empty = { dims: [1, 1, 1] as V3, data: new Float32Array(4) };
    const twin = new VtTwin({ systems: sc.tree.systemBuffer(), nodes: sc.tree.nodes, prims: P, tables: T, frame: { pix: [pix, 1e-7, 0, 0], systems: sc.content.length }, atlas: { c0: empty, c1: empty, c2: empty }, gas: { levels: 1, texel: () => [0, 0, 0, 0] } } as unknown as VtTwinTree);
    const F = { params: VtPrimRows.float('params'), params2: VtPrimRows.float('params2'), frame: VtPrimRows.float('frame'), kind: VtPrimRows.float('centre', 'kind') };
    const groupSkip = (i: number, ol: V3, dl: V3, begin: number, t0: number, t1: number, fp0: number, rate: number, lw: number, want = 0xffffffff): number => {
      const b = i * VT_PRIM_FLOATS, p = b + F.params, mask = P[p + 3]! >>> 0, skip = P[p + 2]! >>> 0;
      if ((mask & want) === 0) return skip;
      const oc: V3 = [ol[0] - P[b]!, ol[1] - P[b + 1]!, ol[2] - P[b + 2]!];
      const vv = Math.max(dl[0] * dl[0] + dl[1] * dl[1] + dl[2] * dl[2], 1e-30);
      const tc = -(oc[0] * dl[0] + oc[1] * dl[1] + oc[2] * dl[2]) / vv;
      const lo = (mask & (1 << VtPrimKind.CLOUD)) !== 0 && t0 <= begin ? -1e30 : t0;
      const cl = Math.min(t1, Math.max(lo, tc));
      const nx = oc[0] + cl * dl[0], ny = oc[1] + cl * dl[1], nz = oc[2] + cl * dl[2];
      const r0 = P[p]!, kFp = P[p + 1]!;
      let lim = r0;
      if (kFp > 0) {
        const speed = Math.sqrt(vv), beta = kFp * rate * lw / speed;
        const tFp = (Math.max(tc, t1, 0) + (r0 + kFp * Math.max(fp0, 0) * lw) / speed) / Math.max(1 - beta, 0.25);
        lim += kFp * Math.max(fp0 + rate * tFp, 0) * lw;
      }
      return nx * nx + ny * ny + nz * nz > lim * lim ? skip : 0;
    };
    /** 0: not met. Else what it can add at this ray, as a share of its light or dust at its middle (1 for what has a map). */
    const meets = (i: number, ol: V3, dl: V3, t0: number, t1: number, fp0: number, rate: number, lw: number): number => {
      const b = i * VT_PRIM_FLOATS, kind = kinds[b + F.kind]! & 255, p = b + F.params, oc = [ol[0] - P[b]!, ol[1] - P[b + 1]!, ol[2] - P[b + 2]!] as V3, dd = dl[0] * dl[0] + dl[1] * dl[1] + dl[2] * dl[2];
      if (kind === VtPrimKind.CAVITY) {
        const r = 2 * P[p]! + Math.max(P[p + 3]!, 0), vv = dl[0] * dl[0] + dl[1] * dl[1], ts = Math.min(t1, Math.max(t0, -(oc[0] * dl[0] + oc[1] * dl[1]) / Math.max(vv, 1e-30)));
        return (oc[0] + dl[0] * ts) ** 2 + (oc[1] + dl[1] * ts) ** 2 <= r * r ? 1 : 0;
      }
      if (kind === VtPrimKind.CLOUD || kind === VtPrimKind.CLUSTER) {
        const M = [0, 1, 2].map(k => [P[b + F.frame + 4 * k]!, P[b + F.frame + 4 * k + 1]!, P[b + F.frame + 4 * k + 2]!]), dot = (a: number[], c: V3) => a[0]! * c[0] + a[1]! * c[1] + a[2]! * c[2];
        const u = M.map(r => dot(r, oc)), v = M.map(r => dot(r, dl)), vv = Math.max(v[0]! ** 2 + v[1]! ** 2 + v[2]! ** 2, 1e-30), ts = -(u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) / vv;
        const fp = (fp0 + rate * Math.max(ts, 0)) * lw, soft = kind === VtPrimKind.CLUSTER ? 1 / (1 + .25 / 3 * fp * fp * M.reduce((s, r) => s + r[0]! ** 2 + r[1]! ** 2 + r[2]! ** 2, 0)) : 1;
        const q = u.reduce((s, x, k) => s + (x + ts * v[k]!) ** 2, 0) * soft; if (q > 30) return 0;
        const reach = kind === VtPrimKind.CLUSTER ? Math.sqrt((30 - q) / vv) : 0; if (!(ts + reach >= t0 && ts - reach < t1)) return 0;
        // A cloud in optical depth, not as a share.
        const deep = P[p]! * Math.sqrt(dd / vv) * Math.exp(-.5 * q); return kind === VtPrimKind.CLOUD ? deep < 1e-4 ? 0 : deep : Math.exp(-.5 * q);
      }
      const ts = Math.min(t1, Math.max(t0, -(oc[0] * dl[0] + oc[1] * dl[1] + oc[2] * dl[2]) / Math.max(dd, 1e-30))), near = (oc[0] + ts * dl[0]) ** 2 + (oc[1] + ts * dl[1]) ** 2 + (oc[2] + ts * dl[2]) ** 2, fp = (fp0 + rate * Math.max(ts, 0)) * lw, gauss = (s2: number) => Math.exp(-.5 * near / s2);
      if (kind === VtPrimKind.SUM) { const s2 = Math.max(P[p]!, P[p + 1]!) + .25 * fp * fp; return near <= 30 * s2 ? gauss(s2) : 0; }
      if (kind === VtPrimKind.HII) {
        const r = 4 * (HII_ROW + VT_HII_ROWS * P[p]!), pc = P[p + 1]!, rl = T[r]! / pc, core = YOUNG_PC / pc, giant = T[r + 20]!, own = Math.max(1.3 * Math.min(2.6 * T[r]!, T[r + 3]!), 5 * T[r + 11]!);
        const mapped = rl > 3 * fp, s2 = Math.max(.2 * rl * rl, core * core) + .25 * fp * fp;
        const reach = mapped ? Math.max(5.5 * .45 * rl, own / pc) : 5.5 * Math.sqrt(s2), lim = Math.min(reach, P[p + 2]!);
        if (near <= lim * lim) return mapped ? 1 : gauss(s2);
        if (mapped && giant > 0) {
          const og = [0, 1, 2].map(k => oc[k]! - T[r + 16 + k]! / pc), tg = Math.min(t1, Math.max(t0, -(og[0]! * dl[0] + og[1]! * dl[1] + og[2]! * dl[2]) / Math.max(dd, 1e-30)));
          return Math.hypot(...og.map((x, k) => x + tg * dl[k]!)) * pc < T[r + 21]! ? 1 : 0;
        }
        if (giant <= 0 && T[r + 21]! > 0) {
          // gather.wgsl gk_shows
          const og = [0, 1, 2].map(k => oc[k]! - T[r + 16 + k]! / pc), tg = Math.min(t1, Math.max(t0, -(og[0]! * dl[0] + og[1]! * dl[1] + og[2]! * dl[2]) / Math.max(dd, 1e-30))), by = Math.hypot(...og.map((x, k) => x + tg * dl[k]!)) * pc, L = T[r + 21]!, pull = T[r + 19]!, y = Math.max(by - T[r + 22]!, .02 * L), v = y * y / (L * L), s = Math.max(1 - v * Math.sqrt(v), 0), u = (4 * pull * y * y / L ** 3) ** 4;
          if (by < L + T[r + 22]! && 2 * pull * (1 + u) ** -.25 * s > .005 * y) return .5;
        }
        return 0;
      }
      if (kind === VtPrimKind.SHELL) {
        const r = 4 * P[p]!, pc = P[p + 1]!, R = T[r]! / pc, mapped = R > 2 * RM_MIN_PX * fp, s2 = R * R / 3 + .25 * fp * fp, lim = Math.min(mapped ? 1.1 * T[r + 2]! / pc + 3 * fp : 5.5 * Math.sqrt(s2), P[p + 2]!);
        return near <= lim * lim ? mapped ? 1 : gauss(s2) : 0;
      }
      if (kind === VtPrimKind.PN) return near <= P[p + 2]! ** 2 + 7.5 * fp * fp ? gauss((P[p + 2]! / 3.2) ** 2 + .25 * fp * fp) : 0;
      return 0;
    };
    if (rows) {
      // Ray by ray in some rows of the march: what each meets, and the things that have a shape of their own.
      const W = Math.ceil(width / 2), things = new Map<string, { kind: string; rays: number; rows: [number, number]; cols: [number, number]; far: number; px: number; pc: number }>();
      const selected = 'only' in rows ? rows.only : Array.from({ length: rows[1] - rows[0] + 1 }, (_, i) => rows[0] + i);
      for (const gy of selected) {
        let sum = 0, most = 0, shaped = 0, spans = 0, candidates = 0, mostCandidates = 0, regionTests = 0;
        const by: Record<string, number> = {}, listed: Record<string, number> = {};
        for (let gx = 0; gx < W; gx++) {
          const d = direction(2 * gx + 1, 2 * gy + 1), len = Math.hypot(...d), seen = new Set<string>();
          const c = twin.vtBegin({ o: eye, d, t0: nearClip, t1: 1e20, fp0: 0, fpRate: len * pix, jitter: .5 }); let mine = 0, tested = 0;
          for (let n = 0; n < 4096; n++) {
            const s = twin.vtNext(c, false); if (!s.n) break; spans++;
            for (let k = 0; k < s.n; k++) {
              const sys = s.sys[k]!, M = m[sys]!, ol = locals[sys]!, dl = [0, 1, 2].map(j => M[j]! * d[0] + M[j + 4]! * d[1] + M[j + 8]! * d[2]) as V3, lw = twin.localPerWorld(sys), [first, count] = twin.primRange(s.node[k]!);
              const flags = count ? kinds[first * VT_PRIM_FLOATS + F.kind]! : 0;
              const hBegin = first + (flags >>> 8 & 4095), hEnd = first + (flags >>> 20);
              for (let i = hBegin; i < hEnd; i++) {
                const kId = kinds[i * VT_PRIM_FLOATS + F.kind]! & 255;
                if (kId === VtPrimKind.GROUP) { i += groupSkip(i, ol, dl, nearClip, s.t0, s.t1, 0, len * pix, lw, 1 << VtPrimKind.HII); continue; }
                if (kId === VtPrimKind.HII) regionTests++;
              }
              for (let i = first; i < first + count; i++) {
                const kId = kinds[i * VT_PRIM_FLOATS + F.kind]! & 255;
                const kind = NAME[kId] ?? '?';
                tested++;
                listed[kind] = (listed[kind] ?? 0) + 1;
                if (kId === VtPrimKind.GROUP) { i += groupSkip(i, ol, dl, nearClip, s.t0, s.t1, 0, len * pix, lw); continue; }
                if (!(meets(i, ol, dl, s.t0, s.t1, 0, len * pix, lw) > 0)) continue;
                const b = i * VT_PRIM_FLOATS, name = kind, row0 = P[b + F.params]!, unit = P[b + F.params + 1]!, id = `${name} ${row0}`; mine++; by[name] = (by[name] ?? 0) + 1;
                if (name === 'CAVITY' || name === 'CLOUD' || seen.has(id)) continue; seen.add(id);
                const far = Math.hypot(ol[0] - P[b]!, ol[1] - P[b + 1]!, ol[2] - P[b + 2]!), r = name === 'HII' ? T[4 * (HII_ROW + VT_HII_ROWS * row0)]! : name === 'SHELL' ? T[4 * row0]! : P[b + F.params + 2]! * unit / 7, px = r / unit / (far * pix);
                if (px > 3) shaped++;
                const t = things.get(id) ?? { kind: name, rays: 0, rows: [gy, gy] as [number, number], cols: [gx, gx] as [number, number], far: +(far * unit).toFixed(1), px: +px.toFixed(1), pc: +r.toFixed(2) };
                t.rays++; t.rows[1] = gy; t.cols = [Math.min(t.cols[0], gx), Math.max(t.cols[1], gx)]; things.set(id, t);
              }
            }
          }
          candidates += tested; mostCandidates = Math.max(mostCandidates, tested);
          sum += mine; most = Math.max(most, mine);
        }
        record?.({ row: gy, spans, candidates, mostCandidates, regionTests, listed, met: sum, most, shaped, by });
        if (!record) console.log(JSON.stringify({ row: gy, regionTests, listed, candidates: +(candidates / W).toFixed(1), mostCandidates, spans: +(spans / W).toFixed(1), met: +(sum / W).toFixed(1), most, shaped: +(shaped / W).toFixed(2), ...Object.fromEntries(Object.entries(by).map(([k, v]) => [k, +(v / W).toFixed(2)])) }));
      }
      if (record) continue;
      console.log('things over 3 pixels in radius, far and size in parsecs:');
      for (const t of [...things.values()].filter(t => t.px > 3).sort((x, y) => y.rays - x.rays).slice(0, 50)) console.log(JSON.stringify(t));
      continue;
    }
    if (process.env.REGIONS) {
      // The regions that hold most of the sky from here: how far, and by what.
      const r0 = 4 * HII_ROW, list = sc.hii.regions.map((q, i) => { const r = r0 + 4 * VT_HII_ROWS * i, c = q.c.centre, pc = q.pc, d = Math.hypot(...c.map((x, a) => x - locals[q.system]![a]!)) * pc; return { i, far: d, front: T[r]!, widest: T[r + 3]!, cloud: T[r + 11]!, giantAt: Math.hypot(T[r + 16]!, T[r + 17]!, T[r + 18]!), pull: T[r + 19]!, peak: T[r + 20]!, radius: T[r + 21]!, pad: T[r + 22]! }; }).sort((x, y) => x.far - y.far).slice(0, 25);
      for (const q of list) console.log(JSON.stringify(Object.fromEntries(Object.entries(q).map(([k, v]) => [k, +v.toPrecision(4)]))));
      return out;
    }
    if (process.env.SHELLS) {
      // How large the shells are from here, and how much of all their light those of each size give.
      const bins = [.1, .3, 1, 2, 3, 6, 12, Infinity], n = bins.map(() => 0), light = bins.map(() => 0);
      sc.shared.shells.shells.forEach(q => { const at = locals[q.system]!, px = q.s.radiusPc / q.pc / (pix * Math.hypot(...q.at.map((x, a) => x - at[a]!))), k = bins.findIndex(b => px < b); n[k]!++; light[k]! += q.s.ha; });
      const all = light.reduce((x, y) => x + y, 0); console.log(JSON.stringify({ seed, view: view.name, size: width, radiusPxUnder: bins, shells: n, lightPercent: light.map(x => +(100 * x / all).toFixed(1)) }));
      if (process.env.SHELLS === 'only') continue;
    }
    /** A shell or a nebula under three pixels in radius is a screen of light (rm_is_small, pn_is_small). */
    const nameHere = (i: number, ol: V3, dl: V3, t0: number, t1: number, pixelRate: number) => {
      const b = i * VT_PRIM_FLOATS, name = NAME[kinds[b + F.kind]! & 255] ?? '?'; if (name !== 'SHELL' && name !== 'PN') return name;
      const at = Math.min(t1, Math.max(t0, -[0, 1, 2].reduce((x, a) => x + (ol[a]! - P[b + a]!) * dl[a]!, 0) / dl.reduce((x, y) => x + y * y, 0)));
      const radius = (name === 'SHELL' ? T[4 * P[b + F.params]!]! / P[b + F.params + 1]! : P[b + F.params + 2]! / PN_REACH);
      return radius <= RM_MIN_PX * pixelRate * at ? `${name} small` : name;
    };
    const gx = Math.ceil(width / 2 / 16), gy = Math.ceil(height / 2 / 2), tiles = { all: 0, before: 0, after: 0 }, by: Record<string, { any: number; only: number; faint: number; perRay: number }> = {}, faintOnly = { tiles: 0 };
    let rays = 0;
    for (let tile = 5; tile < gx * gy; tile += every) {
      const met = new Map<string, number>();
      for (let li = 0; li < 32; li++) {
        const x = 2 * ((tile % gx) * 16 + li % 16) + 1, y = 2 * (Math.floor(tile / gx) * 2 + (li >> 4)) + 1; if (x > width || y > height) continue;
        const d = direction(x, y), len = Math.hypot(...d);
        const c = twin.vtBegin({ o: eye, d, t0: nearClip, t1: 1e20, fp0: 0, fpRate: len * pix, jitter: .5 }); rays++;
        for (let n = 0; n < 4096; n++) {
          const s = twin.vtNext(c, false); if (!s.n) break;
          for (let k = 0; k < s.n; k++) {
            const sys = s.sys[k]!, M = m[sys]!, ol = locals[sys]!, dl = [0, 1, 2].map(j => M[j]! * d[0] + M[j + 4]! * d[1] + M[j + 8]! * d[2]) as V3, lw = twin.localPerWorld(sys), [first, count] = twin.primRange(s.node[k]!);
            for (let i = first; i < first + count; i++) {
              if ((kinds[i * VT_PRIM_FLOATS + F.kind]! & 255) === VtPrimKind.GROUP) { i += groupSkip(i, ol, dl, nearClip, s.t0, s.t1, 0, len * pix, lw); continue; }
              const v = meets(i, ol, dl, s.t0, s.t1, 0, len * pix, lw); if (v > 0) { const name = nameHere(i, ol, dl, s.t0, s.t1, len * pix * lw); met.set(name, Math.max(met.get(name) ?? 0, v)); (by[name] ??= { any: 0, only: 0, faint: 0, perRay: 0 }).perRay++; }
            }
          }
        }
      }
      tiles.all++; if (met.size) tiles.before++;
      const rest = [...met].filter(([k]) => k !== 'CAVITY' && k !== 'CLOUD' && !k.endsWith(' small')); if (rest.length) tiles.after++;
      // Every meeting of the tile is under a thousandth of its thing's own middle (a cloud: of an optical depth).
      if (rest.length && rest.every(([, v]) => v < 1e-3)) faintOnly.tiles++;
      for (const [k, v] of met) { const b = by[k]!; b.any++; if (v < 1e-3) b.faint++; if (k !== 'CAVITY' && rest.length === 1) b.only++; }
    }
    const pct = (n: number) => +(100 * n / tiles.all).toFixed(1);
    out.push({ preset, seed: params.seed, view: view.name, tiles: tiles.all, rays, nodes: sc.tree.count, prims: sc.prims.map(p => p.length), toPrimBefore: pct(tiles.before), toPrimNow: pct(tiles.after), nowAllFaint: pct(faintOnly.tiles),
      kinds: Object.fromEntries(Object.entries(by).map(([k, b]) => [k, { tiles: pct(b.any), alone: pct(b.only), faint: pct(b.faint), meetingsARay: +(b.perRay / rays).toFixed(2) }])) });
    console.log(JSON.stringify(out.at(-1)));
  }
  return out;
}
