import { smoothstep01, type GalaxyStructureContext } from '../galaxy-field';
import { barDustSpine } from '../disc/features';
import { quatFromTangentAndNormal } from '../disc/rotation';

export function barLane(input: {
  ctx: GalaxyStructureContext;
  p: GalaxyStructureContext['params'];
  chi: number;
  i: number;
  u1: number;
  u2: number;
  u3: number;
  g1: number;
  g2: number;
  useColumn: boolean;
  hzColdGmc: number;
  densScale: number;
  tauScale: number;
  dustStr: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  q: [number, number, number, number];
  tauV0: number;
  logUmin: number;
  gammaPdr: number;
  detail: number;
}) {
  const { ctx, p, chi, i, u1, u2, u3, g1, g2, useColumn, hzColdGmc, densScale,
    tauScale, dustStr } = input;
  let { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail } = input;
  const bLen = Math.max(p.barLen, 0.25);
  const cB = Math.cos(ctx.barAngleRad);
  const sB = Math.sin(ctx.barAngleRad);
  const aX2 = useColumn ? ctx.rings?.x2 ?? 0.17 * bLen : 0.17 * bLen;
  const bX2 = 0.76 * aX2;
  if (u1 < 0.3) {
    const th = 2.0 * Math.PI * u2;
    const lx = (bX2 + g1 * 0.012 * bLen) * Math.cos(th);
    const ly = (aX2 + g1 * 0.014 * bLen) * Math.sin(th);
    const ltx = -bX2 * Math.sin(th) * chi;
    const lty = aX2 * Math.cos(th) * chi;
    x = cB * lx - sB * ly;
    y = sB * lx + cB * ly;
    z = g2 * hzColdGmc * 0.75;
    q = quatFromTangentAndNormal(cB * ltx - sB * lty, sB * ltx + cB * lty, 0);
    sx = 0.048 * Math.max(bLen, 0.5) * densScale;
    sy = 0.017 * Math.max(bLen, 0.5) * densScale;
    sz = hzColdGmc * 0.85;
    tauV0 = (0.58 + 0.48 * u3) * dustStr * tauScale;
    logUmin = 1.25;
    gammaPdr = 0.45;
  } else {
    const armSign = i % 2 === 0 ? 1 : -1;
    const sFrac = u2;
    const [lx0, ly0] = barDustSpine(ctx, armSign, sFrac, bLen, aX2);
    const ds = 0.014;
    const [lxA, lyA] = barDustSpine(ctx, armSign, Math.max(0.0, sFrac - ds), bLen, aX2);
    const [lxB, lyB] = barDustSpine(ctx, armSign, Math.min(1.0, sFrac + ds), bLen, aX2);
    const dlx = lxB - lxA;
    const dly = lyB - lyA;
    const dn = Math.max(Math.hypot(dlx, dly), 1e-6);
    const nxL = -dly / dn;
    const nyL = dlx / dn;
    const lx = lx0 + nxL * g1 * 0.011 * bLen;
    const ly = ly0 + nyL * g1 * 0.011 * bLen;

    x = cB * lx - sB * ly;
    y = sB * lx + cB * ly;
    z = g2 * hzColdGmc * 0.8;
    q = quatFromTangentAndNormal(cB * dlx - sB * dly, sB * dlx + cB * dly, 0);
    sx = 0.068 * Math.max(bLen, 0.45) * densScale;
    sy = 0.017 * Math.max(bLen, 0.45) * densScale;
    sz = hzColdGmc * 0.85;
    tauV0 = (0.52 + 0.5 * u3) * dustStr * tauScale;
    logUmin = 0.62;
    gammaPdr = 0.18;
    detail = 1.35;
  }
  return { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail };
}

export function nuclearLane(input: {
  ctx: GalaxyStructureContext;
  chi: number;
  i: number;
  u1: number;
  u2: number;
  u3: number;
  g1: number;
  g2: number;
  useColumn: boolean;
  hzColdGmc: number;
  densScale: number;
  tauScale: number;
  dustStr: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  q: [number, number, number, number];
  tauV0: number;
  logUmin: number;
  gammaPdr: number;
  detail: number;
  gradient: number;
  nuclear: boolean;
}) {
  const { ctx, chi, i, u1, u2, u3, g1, g2, useColumn, hzColdGmc, densScale,
    tauScale, dustStr } = input;
  let { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail, gradient,
    nuclear } = input;
  // source: ESTIMATE, hand-set M51/NGC 1097 nuclear dust spiral
  const r = 0.024 * Math.pow(0.3 / 0.024, u1);
  nuclear = true;
  const mNuc = Math.max(3, ctx.armsEff || 3);
  const armNuc = i % mNuc;
  const wigNuc = 0.14 * Math.sin(3.8 * Math.log(r / 0.024) + armNuc * 2.1);
  const phi =
    ctx.barAngleRad +
    (2.0 * Math.PI * armNuc) / mNuc +
    chi * (Math.log(r / 0.024) / 0.29 + wigNuc) +
    g1 * 0.14;
  x = r * Math.cos(phi);
  y = r * Math.sin(phi);
  z = g2 * Math.min(hzColdGmc * 0.62, Math.max(0.09 * r, 0.0028));
  const pitchNuc = Math.atan(0.29);
  const tang = phi + chi * (Math.PI * 0.5 - pitchNuc) + (u2 - 0.5) * 0.24;
  q = quatFromTangentAndNormal(Math.cos(tang), Math.sin(tang), 0);
  sx = Math.max(0.27 * r, 0.0082) * densScale;
  sy = Math.max(0.078 * r, 0.0028) * densScale;
  sz = Math.min(hzColdGmc * 0.68, Math.max(0.11 * r, 0.0032));
  const nucTurb = Math.min(Math.exp(0.36 * g2 - 0.065), 2.3);
  tauV0 =
    (0.74 + 0.92 * u3) *
    nucTurb *
    dustStr *
    tauScale *
    (1.0 - 0.35 * smoothstep01(0.22, 0.3, r));
  logUmin = 0.95;
  if (useColumn) gradient = 1.1;
  else logUmin -= 1.1 * r;
  gammaPdr = 0.3;
  detail = 1.5;
  return { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail, gradient,
    nuclear };
}
