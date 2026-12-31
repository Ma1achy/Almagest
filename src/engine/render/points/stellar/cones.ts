import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../camera/flight/state';
import { MIN_VOLUME_SIGMA, SCENE_RD } from '../../../../core/physics/dynamics/units';
import { discMetals, stellarBudget, thickMetals } from '../../../../makers/cosmos/galaxy/physics/galaxy-model';
import { BAR_Q, barShape } from '../../../../makers/cosmos/galaxy/physics/stellar/bar.twin';
import { evalTngStellarPopulation } from '../../../../makers/cosmos/galaxy/subsystems/disc/features';
import { evalDiscWarpZ } from '../../../../makers/cosmos/galaxy/subsystems/disc/warp';
import {
  BAR_TIP_R,
  barHook,
  buildGalaxyStructureContext,
  evalBarSweptGap,
  evalSpiralPotentialResponse,
  smoothstep01,
  type GalaxyStructureContext,
} from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { stellarComponentModel } from '../../../../makers/cosmos/galaxy/scene/stellar/places';
import { type VtPlace } from '../../../../makers/cosmos/galaxy/scene/placement';
import {
  packHalf2x16AsU32,
  packPopulationBits,
  SourceShape,
  GalacticComponent,
  withArchetype,
  Word,
  STELLAR_POINT_FLOATS as stride,
} from '../../../../makers/cosmos/galaxy/types';
import { fieldLF, stellarBins } from '../../../../makers/cosmos/galaxy/scene/stellar/luminosity';
import { galaxyScale } from '../../../../makers/cosmos/galaxy/scene/units';
import { hash } from '../../../../makers/cosmos/galaxy/scene/stellar/tree';
import { smooth, FIELD_CAP } from '../../../../makers/cosmos/galaxy/scene/stellar/projection';
import { projectedFraction } from '../../camera/flight/stellar';
import { type StellarPackets } from './field';

export const REUSE_MARGIN = 0.15;
export const SUPERSET_CAP = 2 * FIELD_CAP;

export function axes(s: Float32Array, o: number, floor: number) {
  const q = o + Word.quat;
  const inv = 1 / Math.hypot(s[q]!, s[q + 1]!, s[q + 2]!, s[q + 3]!);
  const x = s[q]! * inv,
    y = s[q + 1]! * inv,
    z = s[q + 2]! * inv,
    w = s[q + 3]! * inv;
  const a = Math.max(floor, s[o + Word.scale]!),
    b = Math.max(floor, s[o + Word.scale + 1]!),
    c = Math.max(floor, s[o + Word.scale + 2]!);
  return [
    (1 - 2 * (y * y + z * z)) * a,
    2 * (x * y - z * w) * b,
    2 * (x * z + y * w) * c,
    2 * (x * y + z * w) * a,
    (1 - 2 * (x * x + z * z)) * b,
    2 * (y * z - x * w) * c,
    2 * (x * z - y * w) * a,
    2 * (y * z + x * w) * b,
    (1 - 2 * (x * x + y * y)) * c,
  ];
}
type Frame = { origin: readonly number[]; shift: number; r: ArrayLike<number> };
export type Cone = { wx: number; wy: number; records: Float32Array; frame: Frame; blocks?: Float64Array };
export type StellarCones = { reserved: number; cones: (Cone & { bin: number; full?: boolean })[] };
export type StellarRefill = { bin: number; wx: number; wy: number; frame: Frame };

export const BLOCK = 64;
export function blocksOf(cone: Pick<Cone, 'records' | 'blocks'>): Float64Array {
  if (cone.blocks) return cone.blocks;
  const q = cone.records, n = q.length / stride;
  const out = new Float64Array(4 * Math.ceil(n / BLOCK));
  for (let k = 0, o = 0; k < n; k += BLOCK, o += 4) {
    const end = Math.min(n, k + BLOCK) * stride;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = k * stride; i < end; i += stride) {
      const x = q[i]! + q[i + 8]!, y = q[i + 1]! + q[i + 9]!, z = q[i + 2]! + q[i + 10]!;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    out[o] = (x0 + x1) / 2; out[o + 1] = (y0 + y1) / 2; out[o + 2] = (z0 + z1) / 2;
    out[o + 3] = Math.sqrt(dx * dx + dy * dy + dz * dz) / 2;
  }
  return cone.blocks = out;
}

export type Listed = Pick<Cone, 'records' | 'blocks'>;
export function placer({ origin, shift, r }: Frame, wx: number, wy: number) {
  const [ox, oy, oz] = origin as [number, number, number];
  const r0 = r[0]!, r1 = r[1]!, r2 = r[2]!;
  const r3 = r[3]!, r4 = r[4]!, r5 = r[5]!;
  const r6 = r[6]!, r7 = r[7]!, r8 = r[8]!;
  const sx = Math.sqrt(1 + wx * wx) * (1 + 1e-9), sy = Math.sqrt(1 + wy * wy) * (1 + 1e-9);
  return (m: Float64Array, o: number) => {
    const x = m[o]! - ox, y = m[o + 1]! - oy, z = m[o + 2]! - oz, radius = m[o + 3]!;
    const distance = shift - x * r6 - y * r7 - z * r8;
    const slack = 1e-12 * (Math.abs(shift) + Math.abs(x) + Math.abs(y) + Math.abs(z));
    const ix = wx * distance - Math.abs(x * r0 + y * r1 + z * r2);
    const iy = wy * distance - Math.abs(x * r3 + y * r4 + z * r5);
    const ax = radius * sx + slack, ay = radius * sy + slack;
    return ix < -ax || iy < -ay ? -1 : ix > ax && iy > ay ? 1 : 0;
  };
}
export function crowds(list: Listed | undefined, place: ReturnType<typeof placer>, room: number) {
  if (!list) return false;
  const m = blocksOf(list), n = list.records.length / stride;
  if (n < room) return false;
  let sure = 0;
  for (let k = 0, o = 0; k < n && sure < room; k += BLOCK, o += 4)
    if (place(m, o) > 0) sure += Math.min(BLOCK, n - k);
  return sure >= room;
}

function zRotatedAxes(a: number, b: number, c: number, cos: number, sin: number): number[] {
  const sa = Math.max(MIN_VOLUME_SIGMA, a);
  const sb = Math.max(MIN_VOLUME_SIGMA, b);
  const sc = Math.max(MIN_VOLUME_SIGMA, c);
  return [cos * sa, -sin * sb, 0, sin * sa, cos * sb, 0, 0, 0, sc];
}

function transformRoot(x: number, y: number, z: number, m: number[], place?: VtPlace) {
  if (!place) return { x, y, z, axes: m };
  const r = place.rotation, s = place.scale, c = place.centre;
  const rx = c[0] + s * (r[0]! * x + r[1]! * y + r[2]! * z);
  const ry = c[1] + s * (r[3]! * x + r[4]! * y + r[5]! * z);
  const rz = c[2] + s * (r[6]! * x + r[7]! * y + r[8]! * z);
  const axes = new Array<number>(9);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      axes[3 * row + col] = s * (
        r[3 * row]! * m[col]! +
        r[3 * row + 1]! * m[3 + col]! +
        r[3 * row + 2]! * m[6 + col]!
      );
    }
  }
  return { x: rx, y: ry, z: rz, axes };
}

export function catalogue(data: StellarPackets, lf: ReturnType<typeof fieldLF>) {
  const roots: {
    association: { seed: number; radiusPc: number; strength: number };
    x: number;
    y: number;
    z: number;
    spec: number;
    bins: ReturnType<typeof stellarBins>;
    axes: number[];
    seed: number;
    meta: number;
  }[] = [];

  const toContext = (partial: StellarPackets['structureCtx']): GalaxyStructureContext =>
    'arms' in partial && Array.isArray(partial.arms)
      ? (partial as GalaxyStructureContext)
      : buildGalaxyStructureContext(partial.params, true);

  const parts: { ctx: GalaxyStructureContext; place?: VtPlace }[] = data.galaxies?.length
    ? data.galaxies.map(g => ({ ctx: g.ctx, place: g.place }))
    : [{ ctx: toContext(data.structureCtx) }];

  const pc = galaxyScale(data.structureCtx.params) * 1000;
  let rootIndex = 0;

  for (const [partIndex, part] of parts.entries()) {
    const ctx = part.ctx;
    const p = ctx.params;
    const model = stellarComponentModel(ctx);
    const { plan } = model;
    const totalLum = plan.totalStellarLum1e6LsunR;
    if (!(totalLum > 0)) continue;

    const pushRoot = (
      x: number, y: number, z: number, m: number[], lum: number,
      logAge: number, logZ: number, component: number, clsId: number, id: number,
    ) => {
      if (!(lum > 1e-9)) return;
      const placed = transformRoot(x, y, z, m, part.place);
      const spec = packHalf2x16AsU32(logAge, logZ);
      const seed = hash((p.seed >>> 0) ^ ((partIndex << 24) + id) ^ Math.imul(rootIndex++, 0x9e3779b9));
      const mx = Math.hypot(placed.axes[0]!, placed.axes[3]!, placed.axes[6]!);
      const my = Math.hypot(placed.axes[1]!, placed.axes[4]!, placed.axes[7]!);
      const mz = Math.hypot(placed.axes[2]!, placed.axes[5]!, placed.axes[8]!);
      roots.push({
        association: {
          seed,
          radiusPc: 4 * pc * Math.max(mx, my, mz),
          strength: 0.29 + 0.49 * smooth((9.7 - logAge) / 2),
        },
        x: placed.x,
        y: placed.y,
        z: placed.z,
        spec,
        bins: stellarBins(lum, logAge, logZ, lf),
        axes: placed.axes,
        seed,
        meta: withArchetype(packPopulationBits(clsId, component, 0, 0), SourceShape.POINT_STAR),
      });
    };

    const qBulge = Math.min(Math.max(p.bulgeFlat, 0.22), 1);
    const prolate = Boolean(p.prolate);
    const twistDeg = p.isophoteTwistDeg ?? 0;
    if (plan.wBulge > 1e-6) {
      model.bulgeShells.forEach((shell, k) => {
        const pa = ctx.barAngleRad + ((twistDeg * (k / Math.max(model.bulgeShells.length - 1, 1) - 0.35)) * Math.PI) / 180;
        const axA = shell.sigma;
        const axB = prolate ? shell.sigma * qBulge : shell.sigma * (0.92 + 0.08 * qBulge);
        const axC = prolate ? shell.sigma * qBulge * 0.96 : shell.sigma * qBulge;
        pushRoot(0, 0, 0, zRotatedAxes(axA, axB, axC, Math.cos(pa), Math.sin(pa)),
          totalLum * plan.wBulge * shell.lumFrac, 10.0, -0.05, GalacticComponent.BULGE, 0, 10000 + k);
      });
    }

    if (plan.wHalo > 1e-6) {
      const qHalo = Math.min(Math.max(model.haloFlat, 0.22), 1);
      model.haloShells.forEach((shell, k) => {
        const pa = ctx.barAngleRad + 0.18 + ((0.5 * twistDeg * (k / Math.max(model.haloShells.length - 1, 1) - 0.35)) * Math.PI) / 180;
        const axA = shell.sigma;
        const axB = prolate ? shell.sigma * qHalo : shell.sigma * (0.92 + 0.08 * qHalo);
        const axC = prolate ? shell.sigma * qHalo * 0.96 : shell.sigma * qHalo;
        pushRoot(0, 0, 0, zRotatedAxes(axA, axB, axC, Math.cos(pa), Math.sin(pa)),
          totalLum * plan.wHalo * shell.lumFrac, 10.05, -1.2, GalacticComponent.HALO, 0, 20000 + k);
      });
    }

    if (plan.wBar > 1e-6) {
      const bLen = Math.max(p.barLen, 0.25);
      const qBar = Math.max(0.15, Math.min(0.8, p.barWidth ?? BAR_Q));
      const cB = Math.cos(ctx.barAngleRad), sB = Math.sin(ctx.barAngleRad);
      const nu = 16, nv = 3, du = 2 / nu, dv = (2 * qBar) / nv;
      const barCells: { u: number; v: number; w: number }[] = [];
      let barSum = 0;
      for (let iu = 0; iu < nu; iu++) {
        const u = -1 + (iu + 0.5) * du;
        for (let iv = 0; iv < nv; iv++) {
          const v = -qBar + (iv + 0.5) * dv;
          const w = barShape(u, v, qBar);
          if (w > 0) { barSum += w; barCells.push({ u, v, w }); }
        }
      }
      const baseHz = Math.max(p.thick * 0.72, 0.02);
      const barAxes = zRotatedAxes(0.55 * du * bLen, 0.55 * dv * bLen, baseHz, cB, sB);
      barCells.forEach((cell, idx) => {
        const au = Math.abs(cell.u);
        const lx = cell.u * bLen;
        const ly = cell.v * bLen + ctx.winding * Math.sign(cell.u || 1) * barHook(au) * bLen + bLen * plan.bend * cell.u * cell.u;
        pushRoot(cB * lx - sB * ly, sB * lx + cB * ly, 0, barAxes,
          totalLum * plan.wBar * cell.w / Math.max(barSum, 1e-12), 9.8 - 0.2 * au, -0.1, GalacticComponent.BAR, 0, 30000 + idx);
      });
    }

    if (plan.wRing > 1e-6) {
      const rBarRef = Math.max(p.barLen, 0.25) * BAR_TIP_R;
      const rInnerBase = 0.38 * (1 - ctx.wBar) + ctx.wBar * Math.max(p.ringR, rBarRef);
      const rInnerSmooth = Math.max(p.ringR, 0.28) * (1 - ctx.wBar) + rInnerBase * ctx.wBar;
      const rMajor = (!p.unrestricted && plan.barVal > 0 && ctx.rings ? ctx.rings.inner : rInnerSmooth);
      const qAxis = 1 - 0.12 * ctx.wBar;
      const cB = Math.cos(ctx.barAngleRad), sB = Math.sin(ctx.barAngleRad);
      const nRing = 32, dPhi = (2 * Math.PI) / nRing, hz = Math.max(p.thick * 0.46, 0.015);
      for (let k = 0; k < nRing; k++) {
        const th = (k + 0.5) * dPhi;
        const lx = rMajor * Math.cos(th), ly = rMajor * qAxis * Math.sin(th);
        const x = cB * lx - sB * ly, y = sB * lx + cB * ly;
        const z = evalDiscWarpZ(ctx, Math.hypot(x, y), Math.atan2(y, x));
        const ang = Math.atan2(y, x);
        pushRoot(x, y, z, zRotatedAxes(0.065 * rMajor, 0.55 * rMajor * dPhi, hz, Math.cos(ang), Math.sin(ang)),
          totalLum * plan.wRing / nRing, 9.1, -0.05, GalacticComponent.DISC, 0, 35000 + k);
      }
    }

    const discTotalShare = plan.wDisc + plan.field + plan.dispersed;
    if (discTotalShare > 1e-6) {
      const thickShare = plan.isPureIrregular ? 0 : model.thickLight;
      const thinLum = totalLum * (plan.wDisc * (1 - thickShare) + plan.field + plan.dispersed);
      const thickLum = totalLum * plan.wDisc * thickShare;
      const aStr = Math.min(Math.max(p.armStrength, 0), 1) * smoothstep01(0, 1, p.arms);
      const focus = smoothstep01(0, 0.45, p.scaffoldOnly ? 0 : aStr);

      if (thinLum > 1e-9) {
        const nR = 18, nPhi = 24, rMax = 3.8, dPhi = (2 * Math.PI) / nPhi;
        const cells: { x: number; y: number; z: number; r: number; dr: number; phi: number; hz: number; w: number; age: number; logZ: number; cls: number }[] = [];
        let wSum = 0;
        for (let ir = 0; ir < nR; ir++) {
          const r0 = rMax * (ir / nR) ** 1.35;
          const r1 = rMax * ((ir + 1) / nR) ** 1.35;
          const r = 0.5 * (r0 + r1), dr = r1 - r0;
          const edge = Math.max(0, Math.min(9, r / SCENE_RD) - model.breakRadius);
          const breakCut = Math.exp(-model.breakSlope * edge * edge / (0.26 + edge));
          const rim = plan.trapping * focus * smoothstep01(2.65, 3.85, r / SCENE_RD);
          const swept = plan.isPureIrregular ? 0 : plan.trapping * (1 - smoothstep01(0.78, 1.26, r / Math.max(0.25, p.barLen)));
          const radial = r * dr * Math.exp(-r / (SCENE_RD * 0.92)) * breakCut * (1 - 0.55 * rim) * (1 - 0.39 * swept);
          const flare = 1 + 0.35 * smoothstep01(1.45, 2.65, r);
          const hz = Math.max(p.thick * 0.62, 0.015) * flare;
          const logZ = discMetals(plan.light.stellarMass, r / SCENE_RD);
          for (let ip = 0; ip < nPhi; ip++) {
            const phi = (ip + 0.5) * dPhi;
            const x = r * Math.cos(phi), y = r * Math.sin(phi);
            const z = evalDiscWarpZ(ctx, r, phi);
            const pot = plan.isPureIrregular ? 0 : evalSpiralPotentialResponse(ctx, r, phi);
            const barGap = plan.isPureIrregular ? 1 : 0.85 + 0.15 * evalBarSweptGap(ctx, x, y);
            const w = radial * barGap * (1 + aStr * 0.65 * pot);
            if (!(w > 0)) continue;
            const [logAge] = evalTngStellarPopulation(ctx, r, 0.5 * hz, 0.3 * aStr * pot, 0.5);
            wSum += w;
            cells.push({ x, y, z, r, dr, phi, hz, w, age: logAge, logZ, cls: pot > 0.25 ? 1 : 0 });
          }
        }
        cells.forEach((cell, idx) => {
          pushRoot(
            cell.x, cell.y, cell.z,
            zRotatedAxes(0.55 * cell.dr, Math.max(0.55 * cell.r * dPhi, 0.04), cell.hz, Math.cos(cell.phi), Math.sin(cell.phi)),
            thinLum * cell.w / Math.max(wSum, 1e-12),
            cell.age, cell.logZ, GalacticComponent.DISC, cell.cls, 400000 + idx,
          );
        });
      }

      if (thickLum > 1e-9) {
        const nR = 10, nPhi = 12, rMax = 4.2, dPhi = (2 * Math.PI) / nPhi;
        const logZ = thickMetals(plan.light.stellarMass);
        const cells: { x: number; y: number; z: number; r: number; dr: number; phi: number; hz: number; w: number }[] = [];
        let wSum = 0;
        for (let ir = 0; ir < nR; ir++) {
          const r0 = rMax * (ir / nR) ** 1.3;
          const r1 = rMax * ((ir + 1) / nR) ** 1.3;
          const r = 0.5 * (r0 + r1), dr = r1 - r0;
          const rim = plan.trapping * focus * smoothstep01(2.65, 3.85, r / SCENE_RD);
          const radial = r * dr * Math.exp(-r / (SCENE_RD * 1.16)) * (1 - 0.36 * rim);
          const hz = Math.max(p.thick * 1.75, 0.045) * (1 + 0.25 * smoothstep01(1.45, 2.65, r));
          for (let ip = 0; ip < nPhi; ip++) {
            const phi = (ip + 0.5) * dPhi;
            const x = r * Math.cos(phi), y = r * Math.sin(phi);
            const z = evalDiscWarpZ(ctx, r, phi);
            wSum += radial;
            cells.push({ x, y, z, r, dr, phi, hz, w: radial });
          }
        }
        cells.forEach((cell, idx) => {
          pushRoot(
            cell.x, cell.y, cell.z,
            zRotatedAxes(0.55 * cell.dr, Math.max(0.55 * cell.r * dPhi, 0.06), cell.hz, Math.cos(cell.phi), Math.sin(cell.phi)),
            thickLum * cell.w / Math.max(wSum, 1e-12),
            9.88, logZ, GalacticComponent.DISC, 0, 500000 + idx,
          );
        });
      }
    }
  }

  return roots;
}

export function covers(cone: Cone, origin: readonly number[], shift: number, r: ArrayLike<number>, wx: number, wy: number,
  box: readonly number[]) {
  const { origin: o, shift: sc, r: c } = cone.frame;
  const ex = origin[0]! + shift * r[6]!, ey = origin[1]! + shift * r[7]!, ez = origin[2]! + shift * r[8]!;
  let near = Infinity, far = -Infinity;
  for (let i = 0; i < 8; i++) {
    const d = r[6]! * (ex - box[i & 1 ? 3 : 0]!) + r[7]! * (ey - box[i & 2 ? 4 : 1]!) + r[8]! * (ez - box[i & 4 ? 5 : 2]!);
    near = Math.min(near, d);
    far = Math.max(far, d);
  }
  if (far <= 0) return true;
  near = Math.max(near, 0);
  for (const t of [near, far]) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const ax = sx * wx * t, ay = sy * wy * t;
    const x = ex + ax * r[0]! + ay * r[3]! - t * r[6]! - o[0]!,
      y = ey + ax * r[1]! + ay * r[4]! - t * r[7]! - o[1]!,
      z = ez + ax * r[2]! + ay * r[5]! - t * r[8]! - o[2]!;
    const d = sc - (c[6]! * x + c[7]! * y + c[8]! * z);
    if (d < 0 || Math.abs(c[0]! * x + c[1]! * y + c[2]! * z) > cone.wx * d ||
      Math.abs(c[3]! * x + c[4]! * y + c[5]! * z) > cone.wy * d) return false;
  }
  return true;
}

export function extent(roots: ReturnType<typeof catalogue>) {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const { x, y, z, axes: m } of roots) {
    [x, y, z].forEach((p, i) => {
      const reach = 4 * (Math.abs(m[3 * i]!) + Math.abs(m[3 * i + 1]!) + Math.abs(m[3 * i + 2]!));
      box[i] = Math.min(box[i]!, p - reach);
      box[i + 3] = Math.max(box[i + 3]!, p + reach);
    });
  }
  return box;
}

export function populations(data: StellarPackets, camera: CameraState, reserved: number, prefetch = false) {
  const distant = projectedFraction(camera);
  const params = data.structureCtx.params;
  if (
    !distant ||
    !(reserved >= 0 && reserved < 1) ||
    params.enableCameraStars === false ||
    params.scaffoldOnly ||
    params.nStellar < 1000 ||
    !(params.intrinsicLum1e6LsunR > 0)
  )
    return undefined;
  const { eye, origin, shift } = cameraFrame(camera);
  const range = Math.hypot(...eye);
  const focal = cameraFocalPx(camera);
  const frame: Frame = { origin: [...origin], shift, r: Array.from(cameraRotationMatrix(camera)) };
  const pitch = range / focal;
  const reference = (params.intrinsicLum1e6LsunR * 1e6 * Math.exp(-2)) / (2 * Math.PI * SCENE_RD ** 2);
  const lf = fieldLF(reserved);
  const ml = stellarBudget(params).stellarMass / (params.intrinsicLum1e6LsunR * 1e6);
  return { frame, bins: lf.map(({ share, power: l }, b) => {
    const density = reference * (b === lf.length - 1 ? ml / 0.4 : share / (100 * l));
    const onset = b === lf.length - 1 ? 4 : 6;
    const focus = prefetch ? onset * range * Math.sqrt(density) : focal;
    const spacing = 1 / (pitch * Math.sqrt(density));
    return { share, wx: (camera.width / 2 + 12) / focus, wy: (camera.height / 2 + 12) / focus,
      fade: distant * smooth((spacing - onset) / (onset === 4 ? 2 : 10)) };
  }) };
}
