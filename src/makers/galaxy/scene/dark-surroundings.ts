// What lies around a scene's galaxy: its neighbours (the ones the sky pass
// already draws), a cluster, two clusters after a collision, and the web of
// threads they hang on. Positions in kpc in the scene's frame.
import { neighbours } from '../deep-field';
import { abundanceMatch, stellarMass } from '../physics/halo';
import { body, enclosedOf, galaxyHalo, type DarkBody, type GalaxyHalo, type Term, type Vec3 } from '../physics/dark-matter';
import { G } from '../../../core/dynamics-units';
import { params as physics } from '../physics/data/params';
import type { DarkPlace } from '../../../engine/camera/observe/dark-matter-look';
import { concentration } from '../physics/halo';
import { gaussian, random } from '../../../core/scene-random';

export type Neighbour = ReturnType<typeof neighbours>[number];
/** Most galaxies the sky pass can hold (its tile mask has 64 bits). */
export const MAX_NEIGHBOURS = 64;
export const starsOf = (mr: number) => 1.5*10**(-.4*(mr-4.65));
export const magnitudeOf = (stars: number) => 4.65-2.5*Math.log10(stars/1.5);
const distance = (g: { x: number; y: number; z: number }) => Math.hypot(g.x, g.y, g.z);
export const isSatellite = (g: Neighbour) => distance(g) < 300;

const point = (r: number, u: () => number): Vec3 => {
  const mu = 2*u()-1, phi = 2*Math.PI*u(), rho = r*Math.sqrt(1-mu*mu);
  return [rho*Math.cos(phi), rho*Math.sin(phi), r*mu];
};
const galaxyAt = (p: Vec3, mr: number, passive: boolean, u: () => number): Neighbour => ({
  x: p[0], y: p[1], z: p[2], mr, re: .65*10**(-.115*(mr+15)+.42*(u()-.5)), mu: u(), angle: 2*Math.PI*u(), passive });

export interface ClusterPart { centre: Vec3; halo: GalaxyHalo; members: Neighbour[]; /** Hot gas centre and core radius. */ gas: Vec3; core: number }

/** A cluster's galaxies follow its dark matter, thinned in the core; brightnesses from a Schechter law with alpha = -1. */
function clusterPart(mass: number, centre: Vec3, gas: Vec3, count: number, seed: number): ClusterPart {
  const u = random(seed^0xc1057e4), halo = galaxyHalo(mass, concentration(mass)), { r200 } = halo.shape;
  const members: Neighbour[] = [], total = enclosedOf(halo.terms, 1.4*r200);
  for (let i = 0; i < count; i++) {
    const want = u()*total;
    let lo = 1, hi = 1.4*r200;
    for (let k = 0; k < 30; k++) { const r = (lo+hi)/2; if (enclosedOf(halo.terms, r) < want) lo = r; else hi = r; }
    const r = Math.hypot(lo, 60), p = point(r, u).map((x, k) => x+centre[k]!) as Vec3;
    let mr = 0;
    do mr = -22.6+4.6*u(); while (u() > Math.exp(-(10**(-.4*(mr+21.4))))*1.05);
    members.push(galaxyAt(p, mr, u() < .85-.35*r/(1.4*r200), u));
  }
  return { centre, halo, members, gas, core: .12*r200 };
}

/** Share of the oncoming gas that a gas core meets head on. Set by hand so that the smaller core trails its galaxies by 0.2 Mpc or so. */
const DRAG = .3;
/** Two clusters some time after the smaller fell through: halves of dark matter follow gravity alone, the gas is also held
 * back by the other's gas. Straight-line motion of four points, 1 Myr steps. */
export function collision(m1: number, m2: number, separation: number) {
  const h1 = galaxyHalo(m1, concentration(m1)), h2 = galaxyHalo(m2, concentration(m2));
  const pull = (h: GalaxyHalo, d: number) => -G*enclosedOf(h.terms, Math.abs(d)+1)*d/(d*d+80**2)**1.5*Math.abs(d)/(Math.abs(d)+1);
  const kms = 1.0227e-3, step = 1;
  // From 2.5 Mpc apart at the free-fall speed of the pair.
  const start = 2500, v = Math.sqrt(2*G*(m1+m2)/start), f = m2/(m1+m2);
  const x = [-f*start, (1-f)*start, -f*start, (1-f)*start], w = [f*v, -(1-f)*v, f*v, -(1-f)*v];
  // Gas column of each beta-model through its core, and the drag it feels from the other's density.
  const gas = [m1, m2].map(m => .12*m), core = [.12*h1.shape.r200, .12*h2.shape.r200], cap = [h1.shape.r200, h2.shape.r200];
  const rho = (i: number, d: number) => gas[i]!/(4*Math.PI*core[i]!**2*cap[i]!)/(1+(d/core[i]!)**2);
  let passed = false, time = 0;
  for (; time < 8000; time++) {
    const d = x[1]!-x[0]!;
    if (d < 0) passed = true;
    if (passed && -d > separation) break;
    const a = [pull(h2, x[0]!-x[1]!), pull(h1, x[1]!-x[0]!), pull(h1, x[2]!-x[0]!)+pull(h2, x[2]!-x[1]!), pull(h1, x[3]!-x[0]!)+pull(h2, x[3]!-x[1]!)];
    const dg = x[3]!-x[2]!, dv = w[3]!-w[2]!;
    for (const i of [0, 1]) {
      const other = 1-i, column = 2*rho(i, 0)*core[i]!;
      a[2+i]! += (i ? -1 : 1)*Math.sign(dv)*dv*dv*rho(other, dg)/column*DRAG;
    }
    for (let k = 0; k < 4; k++) { w[k]! += a[k]!*kms*step; x[k]! += w[k]!*kms*step; }
  }
  return { x: x as [number, number, number, number], time, speed: Math.abs(w[1]!-w[0]!), halos: [h1, h2] as const };
}

export function clusterParts(place: DarkPlace, seed: number): ClusterPart[] {
  if (place === 'cluster') {
    // One rich cluster about the subject, and a group falling in: most clusters show one.
    const u = random(seed^0x9707), p = point(1350, u);
    return [clusterPart(6e14, [0, 0, 0], [0, 0, 0], 46, seed), clusterPart(5e13, p, p, 12, seed+1)];
  }
  if (place !== 'collision') return [];
  // The Bullet Cluster's kind: about 6 to 1 in mass (Mastropietro & Burkert 2008), 0.72 Mpc apart after the first passage.
  const { x } = collision(7.1e14, 1.15e14, 720), a = x[0];
  return [clusterPart(7.1e14, [0, 0, 0], [x[2]-a, 0, 0], 40, seed), clusterPart(1.15e14, [x[1]-a, 0, 0], [x[3]-a, 0, 0], 20, seed+1)];
}

/** Every other galaxy of the scene, whether seen by its light or by its halo. */
export function surroundingGalaxies(seed: number, place: DarkPlace = 'field', wide = false): Neighbour[] {
  if (place !== 'field') return clusterParts(place, seed).flatMap(c => c.members).slice(0, MAX_NEIGHBOURS);
  const near = neighbours(seed);
  if (!wide) return near;
  const web = cosmicWeb(seed, place);
  for (const h of web.halos.slice(0, 400).sort((a, b) => Math.hypot(...a.at)-Math.hypot(...b.at))) {
    if (near.length >= MAX_NEIGHBOURS) break;
    if (Math.hypot(...h.at) < 2300) continue;
    const u = random(Math.round(h.at[0]*7+h.at[1]*13));
    near.push(galaxyAt(h.at, magnitudeOf(stellarMass(Math.min(h.mass, 3e13))), h.mass > 4e12, u));
  }
  return near;
}

/** Fill of hot gas, as three terms of a beta = 2/3 model. */
export function gasBody(mass: number, centre: Vec3, core: number, stretch: Vec3 = [1, 1, 1]): DarkBody {
  const terms: Term[] = [[.55, .9], [.3, 2.2], [.15, 5]].map(([share, s]) => ({ s: s!, w: share!*s!/Math.PI }));
  return body(centre, terms, undefined, stretch.map(x => x*core) as Vec3, mass);
}

// ---------------------------------------------------------------- threads

const MEAN = physics.omegaM*2.775e11*.677**2/1e9; // mean matter density, solar masses per kpc^3

/** Shortest tree over the galaxies, where heavy pairs count as closer; each edge becomes a bent chain of long soft bodies. */
export function threads(nodes: { at: Vec3; mass: number }[], seed: number): DarkBody[] {
  const out: DarkBody[] = [], joined = [0], rest = nodes.map((_, i) => i).slice(1), u = random(seed^0x7e4ead);
  const cost = (a: number, b: number) => Math.hypot(...nodes[a]!.at.map((x, i) => x-nodes[b]!.at[i]!))/(nodes[a]!.mass*nodes[b]!.mass/1e24)**.12;
  while (rest.length) {
    let best = [0, 0, Infinity];
    joined.forEach(a => rest.forEach((b, k) => { const c = cost(a, b); if (c < best[2]!) best = [a, k, c]; }));
    const a = nodes[best[0]!]!, b = nodes[rest[best[1]!]!]!;
    joined.push(rest[best[1]!]!);
    rest.splice(best[1]!, 1);
    const d = b.at.map((x, i) => x-a.at[i]!) as Vec3, length = Math.hypot(...d);
    // Measured threads between heavy pairs are 0.25 Mpc wide at 67 times the mean (2109.06198); these pairs are lighter.
    const scale = Math.min(1, (a.mass*b.mass/1e26)**(1/6)), width = 45+150*scale, count = Math.max(4, Math.ceil(length/(1.1*width)));
    const bend = point(.12*length*(.4+u()), u), centre = (t: number) => a.at.map((x, i) => x+t*d[i]!+4*t*(1-t)*bend[i]!) as Vec3;
    const line = MEAN*(12+40*scale)*Math.PI*width*width; // mass per kpc
    for (let i = 0; i < count; i++) {
      const t = (i+.5)/count, p = centre(t), q = centre(Math.min(1, t+.02)), o = centre(Math.max(0, t-.02));
      const along = q.map((x, k) => x-o[k]!) as Vec3, uneven = Math.exp(.45*gaussian(u)-.1);
      out.push(body(p, UNIT, axesAlong(along), [width*uneven**.5, width*uneven**.5, 1.15*length/count], line*length/count*uneven));
    }
  }
  return out;
}
/** One term of unit mass and unit radius. */
export const UNIT: readonly Term[] = [{ s: 1, w: 1/Math.PI }];
export function axesAlong(n: Vec3): Vec3[] {
  const l = Math.hypot(...n), z = n.map(x => x/l) as Vec3, a: Vec3 = Math.abs(z[2]) < .9 ? [0, 0, 1] : [1, 0, 0];
  const c: Vec3 = [a[1]*z[2]-a[2]*z[1], a[2]*z[0]-a[0]*z[2], a[0]*z[1]-a[1]*z[0]], k = Math.hypot(...c), x = c.map(v => v/k) as Vec3;
  return [x, [z[1]*x[2]-z[2]*x[1], z[2]*x[0]-z[0]*x[2], z[0]*x[1]-z[1]*x[0]], z];
}

// ---------------------------------------------------------------- web

const N = 64, CELL = 1500, BOX = N*CELL; // 96 Mpc on a side
export interface WebHalo { at: Vec3; mass: number }
/** Records of WEB_FLOATS: centre, spare, then three map rows with the density scale in the last place. */
export interface Web { cells: Float32Array<ArrayBuffer>; count: number; halos: WebHalo[]; box: number }
export const WEB_FLOATS = 16;

/** In-place radix-2 transform along one axis of an N^3 grid. */
function transform(re: Float64Array, im: Float64Array, axis: number, sign: number) {
  const stride = [1, N, N*N][axis]!, a = new Float64Array(N), b = new Float64Array(N);
  for (let o = 0; o < N*N; o++) {
    const base = axis === 0 ? o*N : axis === 1 ? o%N+Math.floor(o/N)*N*N : o;
    for (let i = 0, j = 0; i < N; i++) {
      a[j] = re[base+i*stride]!; b[j] = im[base+i*stride]!;
      let m = N>>1;
      while (m >= 1 && j & m) { j ^= m; m >>= 1; }
      j |= m;
    }
    for (let len = 2; len <= N; len <<= 1) for (let k = 0; k < len/2; k++) {
      const c = Math.cos(2*Math.PI*k/len), s = sign*Math.sin(2*Math.PI*k/len);
      for (let i = k; i < N; i += len) {
        const j = i+len/2, x = a[j]!*c-b[j]!*s, y = a[j]!*s+b[j]!*c;
        a[j] = a[i]!-x; b[j] = b[i]!-y; a[i]! += x; b[i]! += y;
      }
    }
    for (let i = 0; i < N; i++) { re[base+i*stride] = a[i]!; im[base+i*stride] = b[i]!; }
  }
}
const cube = (re: Float64Array, im: Float64Array, sign: number) => { for (const a of [0, 1, 2]) transform(re, im, a, sign); };

/** Cold dark matter power (Bardeen et al. 1986), shape 0.2, k in h/Mpc. Its height is set by sigma8. */
const power = (k: number) => { const q = k/.2; return k**.965*(Math.log1p(2.34*q)/(2.34*q))**2/Math.sqrt(1+3.89*q+(16.1*q)**2+(5.46*q)**3+(6.71*q)**4); };

let cached: { key: string; web: Web } | undefined;
/** Matter moved from an even grid by gravity's first-order (Zel'dovich) flow, smoothed where orbits have already crossed.
 * Each grid cell stays one soft body of fixed mass, squeezed into sheets, threads and knots as the flow squeezes it. */
export function cosmicWeb(seed: number, place: DarkPlace = 'field'): Web {
  const key = `${seed}/${place}`;
  if (cached?.key === key) return cached.web;
  const n3 = N**3, u = random(seed^0x3eb), re = new Float64Array(n3), im = new Float64Array(n3), h = .677;
  for (let i = 0; i < n3; i++) re[i] = gaussian(u);
  cube(re, im, -1);
  const wave = (i: number) => 2*Math.PI*(i <= N/2 ? i : i-N)/(BOX/1000*h); // h/Mpc
  // sigma8 = 0.81 fixes the height: white noise of unit variance has power (cell volume).
  let s8 = 0;
  for (let i = 0; i < 2000; i++) { const k = 10**(-3+5*i/2000), x = 8*k, W = 3*(Math.sin(x)-x*Math.cos(x))/x**3; s8 += power(k)*W*W*k**3/(2*Math.PI**2)*5*Math.LN10/2000; }
  const amp = .81/Math.sqrt(s8), cell = CELL/1000*h, smooth = 1.05; // Mpc/h, where the field is just non-linear
  const psi = [0, 1, 2].map(() => [new Float64Array(n3), new Float64Array(n3)] as const);
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const k = [wave(x), wave(y), wave(z)], k2 = k[0]!**2+k[1]!**2+k[2]!**2;
    if (!k2) continue;
    const kk = Math.sqrt(k2), f = amp*Math.sqrt(power(kk)/cell**3)*Math.exp(-.5*k2*smooth**2)/n3;
    // psi = i k delta / k^2, in Mpc/h.
    for (const a of [0, 1, 2]) { const g = f*k[a]!/k2; psi[a]![0][i] = -im[i]!*g; psi[a]![1][i] = re[i]!*g; }
  }
  for (const [a, b] of psi) cube(a, b, 1);
  const at = (x: number, y: number, z: number) => ((z+N)%N*N+(y+N)%N)*N+(x+N)%N, toKpc = 1000/h;
  const place0 = new Float64Array(3*n3), stretch: number[][] = new Array(n3), density = new Float64Array(n3);
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const D: number[] = [];
    for (const a of [0, 1, 2]) {
      const p = psi[a]![0];
      place0[3*i+a] = [x, y, z][a]!*CELL+p[i]!*toKpc;
      const d = [p[at(x+1, y, z)]!-p[at(x-1, y, z)]!, p[at(x, y+1, z)]!-p[at(x, y-1, z)]!, p[at(x, y, z+1)]!-p[at(x, y, z-1)]!];
      for (const b of [0, 1, 2]) D.push((a === b ? 1 : 0)+d[b]!*toKpc/(2*CELL));
    }
    // Shape matrix M = D D^T, never thinner than the 0.25 Mpc of measured threads.
    const M = [0, 1, 2].flatMap(a => [0, 1, 2].map(b => D[3*a]!*D[3*b]!+D[3*a+1]!*D[3*b+1]!+D[3*a+2]!*D[3*b+2]!+(a === b ? (250/CELL)**2 : 0)));
    stretch[i] = M;
    density[i] = 1/Math.sqrt(M[0]!*(M[4]!*M[8]!-M[5]!*M[7]!)-M[1]!*(M[3]!*M[8]!-M[5]!*M[6]!)+M[2]!*(M[3]!*M[7]!-M[4]!*M[6]!));
  }
  // Haloes: masses from a Press-Schechter-like count, heaviest first, at the most squeezed cells that are still free.
  // Matched with scatter, as haloes trace matter only on average; each sits at a random place in its cell's own ellipsoid.
  const rank = density.map(d => Math.log(d)+.9*gaussian(u));
  const order = Array.from(rank.keys()).sort((a, b) => rank[b]!-rank[a]!), halos: WebHalo[] = [], volume = (BOX/1000)**3;
  const above = (m: number) => .0018*volume*(m/1e12)**-1*Math.exp(-((m/1.5e14)**.8));
  const grid = new Map<string, number[]>(), wrap = (d: number) => d-BOX*Math.round(d/BOX);
  let used = 0;
  for (const i of order) {
    let lo = 5e11, hi = 3e15;
    for (let k = 0; k < 40; k++) { const m = Math.sqrt(lo*hi); if (above(m) > halos.length+1) lo = m; else hi = m; }
    if (lo < 6e11) break;
    const M = stretch[i]!, l = Math.sqrt(M[0]!), q = [gaussian(u), gaussian(u), gaussian(u)].map(x => .5*CELL*x), a1 = M[3]!/l, b1 = M[6]!/l;
    const c1 = Math.sqrt(M[4]!-a1*a1), d1 = (M[7]!-a1*b1)/c1, e1 = Math.sqrt(M[8]!-b1*b1-d1*d1);
    const off = [l*q[0]!, a1*q[0]!+c1*q[1]!, b1*q[0]!+d1*q[1]!+e1*q[2]!];
    const p = [0, 1, 2].map(a => place0[3*i+a]!+off[a]!), gap = 260*(lo/1e12)**(1/3), c = p.map(x => Math.floor(x/3000));
    let free = true;
    for (let k = 0; k < 125 && free; k++) for (const j of grid.get([c[0]!+k%5-2, c[1]!+Math.floor(k/5)%5-2, c[2]!+Math.floor(k/25)-2].join()) ?? []) {
      const o = halos[j]!;
      if (Math.hypot(...p.map((x, a) => wrap(x-o.at[a]!))) < gap+260*(o.mass/1e12)**(1/3)) { free = false; break; }
    }
    if (!free) continue;
    const key3 = c.join();
    if (!grid.has(key3)) grid.set(key3, []);
    grid.get(key3)!.push(halos.length);
    halos.push({ at: p as Vec3, mass: lo });
    used += lo;
  }
  // The subject hangs on a thread: a modest halo a few Mpc from a heavy one. A cluster is a knot itself.
  const heavy = halos.slice(0, 12);
  let home = 0, score = -Infinity;
  if (place === 'field') halos.forEach((o, i) => {
    if (o.mass > 3e12 || o.mass < 8e11) return;
    const d = Math.min(...heavy.map(q => Math.hypot(...o.at.map((x, a) => wrap(x-q.at[a]!)))));
    const s = -Math.abs(d-7000);
    if (s > score) { score = s; home = i; }
  });
  const origin = halos[home]!.at.slice() as Vec3;
  halos.splice(home, 1);
  for (const o of halos) o.at = o.at.map((x, a) => wrap(x-origin[a]!)) as Vec3;
  // What the haloes hold is taken from the squeezed cells, so the box keeps the cosmic mean.
  const each = MEAN*CELL**3, squeezed = density.reduce((s, d) => s+Math.max(0, 1-1/d), 0), taken = Math.min(.95, used/(each*squeezed));
  const cells = new Float32Array(n3*WEB_FLOATS);
  for (let i = 0; i < n3; i++) {
    const M = stretch[i]!, L = Math.sqrt(M[0]!), a = M[3]!/L, b = M[6]!/L, c = Math.sqrt(M[4]!-a*a), d = (M[7]!-a*b)/c, e = Math.sqrt(M[8]!-b*b-d*d);
    // Inverse of the lower Cholesky factor: the map that makes this body round.
    const k = 1/(.95*CELL), mass = each*(1-taken*Math.max(0, 1-1/density[i]!));
    cells.set([wrap(place0[3*i]!-origin[0]), wrap(place0[3*i+1]!-origin[1]), wrap(place0[3*i+2]!-origin[2]), 0, k/L, 0, 0, 0,
      -a/(L*c)*k, k/c, 0, 0, (a*d-b*c)/(L*c*e)*k, -d/(c*e)*k, k/e, k**3/(L*c*e)*mass], i*WEB_FLOATS);
  }
  const web = { cells, count: n3, halos, box: BOX };
  cached = { key, web };
  return web;
}
export const haloOf = (g: Neighbour) => abundanceMatch(starsOf(g.mr));
