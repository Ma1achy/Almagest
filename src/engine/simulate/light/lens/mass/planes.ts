import type { AngularDiameterKpc, ComovingKpc } from '../../../../../core/units';
import { broken } from '../../../../../core/result';
import { defaultCosmology } from '../../../../../core/physics/cosmology';
import { bend, C, positive, type Lens, type Matrix, type Vec } from './fields';

export interface Depth {
  readonly chi: ComovingKpc;
  readonly distance: AngularDiameterKpc;
}
export const local = (kpc: number): Depth => ({ chi: positive(kpc), distance: kpc });
export function survey(z: number): Depth {
  const plane = defaultCosmology().planeAt(positive(z));
  return { chi: 1000 * plane.comovingMpc, distance: 1000 * plane.angularDiameterMpc };
}
export const efficiency = (l: Depth, s: Depth) => Math.max(0, (s.chi - l.chi) / s.chi);
export const sigmaCritical = (l: Depth, s: Depth) => 1 / (Math.PI * bend * l.distance * efficiency(l, s));
export const sisEinstein = (v: number, l: Depth, s: Depth) => 4 * Math.PI * (v / C)**2 * efficiency(l, s);
export const pointEinstein = (mass: number, l: Depth, s: Depth) =>
  Math.sqrt(bend * mass * efficiency(l, s) / l.distance);

export function images(kind: 'sis' | 'point', beta: number, einstein: number) {
  if (einstein === 0) return { images: [{ theta: beta, mu: 1 }] };
  positive(einstein);
  if (beta === 0) return { ring: einstein, images: [] };
  const u = Math.abs(beta) / einstein, sign = Math.sign(beta);
  if (kind === 'sis') {
    const images = [{ theta: beta + sign * einstein, mu: 1 + 1/u }];
    if (u < 1) images.push({ theta: beta - sign * einstein, mu: 1 - 1/u });
    return { images };
  }
  const d = Math.hypot(u, 2), outer = .5 * (u + d);
  const faint = 2 / (u*d * (u*u + 2 + u*d));
  return { images: [
    { theta: sign * einstein * outer, mu: 1 + faint },
    { theta: -sign * einstein / outer, mu: -faint },
  ] };
}

export function distortion([a,b,c,d]: Matrix) {
  return {
    kappa: 1 - (a+d)/2, gamma1: (d-a)/2, gamma2: -(b+c)/2,
    rotation: (b-c)/2, mu: 1 / (a*d - b*c),
  };
}

export interface Plane { depth: Depth; field: Lens }

export function trace(theta: Vec, planes: readonly Plane[], source: Depth, born = false) {
  const kicks: { depth: Depth; alpha: Vec; jacobian: Matrix }[] = [];
  function crossing(depth: Depth) {
    let [x,y] = theta;
    let a = 1, b = 0, c = 0, d = 1;
    for (const kick of kicks) {
      const w = efficiency(kick.depth, depth);
      x -= w * kick.alpha[0];
      y -= w * kick.alpha[1];
      const [xx,xy,yx,yy] = kick.jacobian;
      a -= w*xx;
      b -= w*xy;
      c -= w*yx;
      d -= w*yy;
    }
    return { beta: [x,y] as Vec, A: [a,b,c,d] as Matrix };
  }
  let previous = 0;
  for (const { depth, field } of planes) {
    if (depth.chi < previous) broken('Unordered lens planes', RangeError);
    previous = depth.chi;
    if (depth.chi >= source.chi) continue;
    const { beta, A } = born ? { beta: theta, A: [1,0,0,1] as Matrix } : crossing(depth);
    const D = depth.distance;
    const { alpha, derivative: [xx,xy,yx,yy] } = field([D*beta[0], D*beta[1]]);
    const [a,b,c,d] = A;
    kicks.push({ depth, alpha, jacobian: [
      D*(xx*a + xy*c), D*(xx*b + xy*d), D*(yx*a + yy*c), D*(yx*b + yy*d),
    ] });
  }
  const result = crossing(source);
  return { ...result, ...distortion(result.A) };
}
