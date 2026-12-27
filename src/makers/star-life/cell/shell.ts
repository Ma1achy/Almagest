import { PcgGenerator, smoothStep } from '../random';
import { starGradientNoise, type Vec3 } from '../growth/surface-noise';
import shellData from './shells.json';

export type { Vec3 } from '../growth/surface-noise';

export const SHELL_KEYS = [
  'facet',
  'swell',
  'turns',
  'arms',
  'ragged',
  'step',
  'creases',
  'crease',
  'face',
  'ribs',
  'worn',
] as const;

export type ShellKey = (typeof SHELL_KEYS)[number];
export type ShellRecord = Record<ShellKey | 'seed', number>;
export type ShellId = keyof typeof shellData.shells;

export const BASE_SHELL: ShellRecord = { ...shellData.base };

export const SHELL_DESIGNS: Readonly<Record<ShellId, ShellRecord>> = {
  astrophage: { ...shellData.base, ...shellData.shells.astrophage },
  young: { ...shellData.base, ...shellData.shells.young },
  old: { ...shellData.base, ...shellData.shells.old },
  lantern: { ...shellData.base, ...shellData.shells.lantern },
};

export const shellDesign = (id: ShellId): ShellRecord => ({ ...SHELL_DESIGNS[id] });

export function relative(base: ShellRecord, seed: number, step = 0.35): ShellRecord {
  const gen = new PcgGenerator([seed, 9]);
  const varied: ShellRecord = { ...base, seed };
  for (const key of SHELL_KEYS) {
    const bounds = shellData.ranges[key];
    const low = bounds[0]!;
    const high = bounds[1]!;
    varied[key] = Math.min(high, Math.max(low, base[key] + step * gen.gauss() * 0.4 * (high - low)));
  }
  return varied;
}

export const SHELL_RANGES = shellData.ranges, SHELL_PARTS = shellData.parts;

const { sqrt, sin, cos, exp, abs, max, min, floor, acos, atan2, tanh, PI } = Math;

export const dotVec = (left: ArrayLike<number>, right: ArrayLike<number>): number =>
  left[0]! * right[0]! + left[1]! * right[1]! + left[2]! * right[2]!;

export const crossVec = (left: Vec3, right: Vec3): Vec3 => [
  left[1] * right[2] - left[2] * right[1],
  left[2] * right[0] - left[0] * right[2],
  left[0] * right[1] - left[1] * right[0],
];

export function unitVec(vec: ArrayLike<number>): Vec3 {
  const norm = max(sqrt(dotVec(vec, vec)), 1e-12);
  return [vec[0]! / norm, vec[1]! / norm, vec[2]! / norm];
}

const safeAcos = (cosine: number): number => acos(min(1, max(-1, cosine)));

export function shellFbm(
  posX: number,
  posY: number,
  posZ: number,
  frequency: number,
  seed: number,
  octaves = 3,
  gain = 0.55,
): number {
  let amp = 1;
  let total = 0;
  let norm = 0;
  let x = posX * frequency;
  let y = posY * frequency;
  let z = posZ * frequency;
  for (let octave = 0; octave < octaves; octave++) {
    total += amp * starGradientNoise(x, y, z, seed + 101 * octave);
    norm += amp * amp;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 5.3;
    z = z * 2.03 + 9.7;
    amp *= gain;
  }
  return total / sqrt(norm);
}

// source: Householder QR factorization of a 3x3 Gaussian matrix as used by NumPy / cloud/star-life shell.py for uniform SO(3)/O(3) rotations.
export function turnOf(seed: number): [Vec3, Vec3, Vec3] {
  const gen = new PcgGenerator([seed, 3]);
  const mat = [0, 1, 2].map(() => [gen.gauss(), gen.gauss(), gen.gauss()]);
  const rot: [Vec3, Vec3, Vec3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let col = 0; col < 2; col++) {
    const belowNorm = sqrt([col + 1, col + 2].reduce((acc, row) => acc + (mat[row]?.[col] ?? 0) ** 2, 0));
    const diag = mat[col]![col]!;
    const beta = -Math.sign(diag) * Math.hypot(diag, belowNorm);
    const tau = (beta - diag) / beta;
    const reflector = [0, 1, 2].map(row => (row < col ? 0 : row === col ? 1 : mat[row]![col]! / (diag - beta)));
    for (let j = 0; j < 3; j++) {
      const proj = tau * reflector.reduce((acc, val, row) => acc + val * mat[row]![j]!, 0);
      for (let row = 0; row < 3; row++) mat[row]![j]! -= proj * reflector[row]!;
    }
    for (let row = 0; row < 3; row++) {
      const proj = tau * reflector.reduce((acc, val, j) => acc + val * rot[row]![j]!, 0);
      for (let j = 0; j < 3; j++) rot[row]![j]! -= proj * reflector[j]!;
    }
  }
  return rot;
}

export interface Ball {
  readonly v: Float64Array;
  readonly t: Uint32Array;
}

const cachedBalls: Ball[] = [];

export function ico(level: number): Ball {
  if (cachedBalls[level]) return cachedBalls[level]!;
  if (!level) {
    const golden = (1 + sqrt(5)) / 2;
    const rawVertices = [
      [-1, golden, 0], [1, golden, 0], [-1, -golden, 0], [1, -golden, 0],
      [0, -1, golden], [0, 1, golden], [0, -1, -golden], [0, 1, -golden],
      [golden, 0, -1], [golden, 0, 1], [-golden, 0, -1], [-golden, 0, 1],
    ];
    cachedBalls[0] = {
      v: Float64Array.from(rawVertices.flatMap(pt => unitVec(pt))),
      t: Uint32Array.from([
        0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
        1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
        3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
        4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
      ]),
    };
    return cachedBalls[0];
  }
  const parent = ico(level - 1);
  const vertCount = parent.v.length / 3;
  const triCount = parent.t.length / 3;
  const edgeKeys = new Float64Array(3 * triCount);
  const makeEdgeKey = (a: number, b: number): number => min(a, b) * vertCount + max(a, b);
  for (let i = 0; i < triCount; i++) {
    const a = parent.t[3 * i]!;
    const b = parent.t[3 * i + 1]!;
    const c = parent.t[3 * i + 2]!;
    edgeKeys[i] = makeEdgeKey(a, b);
    edgeKeys[triCount + i] = makeEdgeKey(b, c);
    edgeKeys[2 * triCount + i] = makeEdgeKey(c, a);
  }
  const uniqueEdges = edgeKeys.slice().sort();
  let edgeCount = 0;
  for (let i = 0; i < uniqueEdges.length; i++) {
    if (!i || uniqueEdges[i] !== uniqueEdges[i - 1]) uniqueEdges[edgeCount++] = uniqueEdges[i]!;
  }
  const nextVerts = new Float64Array(3 * (vertCount + edgeCount));
  nextVerts.set(parent.v);
  for (let i = 0; i < edgeCount; i++) {
    const a = floor(uniqueEdges[i]! / vertCount);
    const b = uniqueEdges[i]! % vertCount;
    nextVerts.set(
      unitVec([
        parent.v[3 * a]! + parent.v[3 * b]!,
        parent.v[3 * a + 1]! + parent.v[3 * b + 1]!,
        parent.v[3 * a + 2]! + parent.v[3 * b + 2]!,
      ]),
      3 * (vertCount + i),
    );
  }
  const findMidVert = (key: number): number => {
    let low = 0;
    let high = edgeCount - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (uniqueEdges[mid]! < key) low = mid + 1;
      else high = mid;
    }
    return vertCount + low;
  };
  const nextTris = new Uint32Array(12 * triCount);
  for (let i = 0; i < triCount; i++) {
    const cA = parent.t[3 * i]!;
    const cB = parent.t[3 * i + 1]!;
    const cC = parent.t[3 * i + 2]!;
    const mAB = findMidVert(edgeKeys[i]!);
    const mBC = findMidVert(edgeKeys[triCount + i]!);
    const mCA = findMidVert(edgeKeys[2 * triCount + i]!);
    nextTris.set([cA, mAB, mCA], 3 * i);
    nextTris.set([cB, mBC, mAB], 3 * (triCount + i));
    nextTris.set([cC, mCA, mBC], 3 * (2 * triCount + i));
    nextTris.set([mAB, mBC, mCA], 3 * (3 * triCount + i));
  }
  cachedBalls[level] = { v: nextVerts, t: nextTris };
  return cachedBalls[level]!;
}

const ICO_FACE_NORMALS = (() => {
  const { v, t } = ico(0);
  return Array.from({ length: 20 }, (_, i) =>
    unitVec([0, 1, 2].map(axis => v[3 * t[3 * i]! + axis]! + v[3 * t[3 * i + 1]! + axis]! + v[3 * t[3 * i + 2]! + axis]!)),
  );
})();

export interface Relief {
  readonly r: number;
  readonly wear: number;
  readonly hollow: number;
}

// source: fullerene carbon-onion 12-pentagon icosahedral faceting, screw-dislocation spiral growth steps and thermal cooling creases (cloud/star-life shell.py).
export function relief(shell: ShellRecord): (dirX: number, dirY: number, dirZ: number) => Relief {
  const seed = Math.trunc(shell.seed);
  const rot = turnOf(seed);
  const gen = new PcgGenerator([seed, 7]);
  const creaseCount = Math.trunc(shell.creases);
  const creaseSites = Array.from({ length: max(creaseCount, 4) }, () => unitVec([gen.gauss(), gen.gauss(), gen.gauss()]));
  const armCount = floor(shell.arms);
  const ribCount = Math.round(shell.ribs);
  const dishRadius = shell.face * 0.8;

  return (x, y, z) => {
    let bestDot = -9;
    let secondDot = -9;
    const rotated: Vec3 = [
      x * rot[0][0] + y * rot[1][0] + z * rot[2][0],
      x * rot[0][1] + y * rot[1][1] + z * rot[2][1],
      x * rot[0][2] + y * rot[1][2] + z * rot[2][2],
    ];
    for (const normal of ICO_FACE_NORMALS) {
      const proj = dotVec(rotated, normal);
      if (proj > bestDot) {
        secondDot = bestDot;
        bestDot = proj;
      } else if (proj > secondDot) {
        secondDot = proj;
      }
    }
    const plane0 = 0.7947 / bestDot;
    const plane1 = 0.7947 / secondDot;
    const cornerSoft = 0.035;
    const blendK = min(1, max(0, 0.5 + 0.5 * (plane1 - plane0) / cornerSoft));
    const polyhedron = (plane1 + (plane0 - plane1) * blendK - cornerSoft * blendK * (1 - blendK)) / 0.86;
    const bodyRadius = 1 + shell.facet * (polyhedron - 1) + shell.swell * 0.05 * shellFbm(x, y, z, 1.5, seed + 1, 3);

    const rimAngle = safeAcos(x);
    const farAngle = PI - rimAngle;
    const azimuth = atan2(z, y);
    const spiralPhase =
      shell.turns * farAngle / PI +
      armCount * azimuth / (2 * PI) +
      shell.ragged * (0.30 * shellFbm(x, y, z, 1.5, seed + 4, 2) + 0.05 * shellFbm(x, y, z, 4.5, seed + 5, 3, 0.5));
    const fracTurn = spiralPhase - floor(spiralPhase);
    const stepFade = smoothStep(0.15, 0.5, farAngle) * smoothStep(0.62, 0.82, rimAngle);
    const stairHeight =
      shell.step *
      0.01 *
      (smoothStep(0, 0.035, fracTurn) - 0.55 * smoothStep(0.06, 1, fracTurn) + 0.55 * exp(-fracTurn / 0.06) * smoothStep(0, 0.03, fracTurn));

    let creaseHeight = 0;
    if (creaseCount) {
      const warped = unitVec([
        x + 0.10 * shellFbm(x, y, z, 2, seed + 11, 2),
        y + 0.10 * shellFbm(x, y, z, 2, seed + 12, 2),
        z + 0.10 * shellFbm(x, y, z, 2, seed + 13, 2),
      ]);
      let site0 = -9;
      let site1 = -9;
      for (const site of creaseSites) {
        const proj = dotVec(warped, site);
        if (proj > site0) {
          site1 = site0;
          site0 = proj;
        } else if (proj > site1) {
          site1 = proj;
        }
      }
      const ang0 = safeAcos(site0);
      const ridgeDist = (safeAcos(site1) - ang0) * 0.5;
      creaseHeight =
        ridgeDist < 0.08
          ? shell.crease *
            0.012 *
            exp(-((ridgeDist / 0.012) ** 2)) *
            smoothStep(-0.5, 0.5, shellFbm(x, y, z, 2.1, seed + 15, 2)) *
            smoothStep(0.02, 0.08, ang0)
          : 0;
    }

    const dishCoord = rimAngle / dishRadius;
    const hollow = smoothStep(1.02, 0.93, dishCoord);
    const dishLip = exp(-(((dishCoord - 1.04) / 0.05) ** 2));
    const dishRibs = sin(azimuth * ribCount) * smoothStep(0.25, 0.6, dishCoord) * smoothStep(0.97, 0.85, dishCoord);
    const dishRings = cos(dishCoord * 24) * smoothStep(0.05, 0.2, dishCoord) * smoothStep(0.97, 0.85, dishCoord);
    const coarseR =
      bodyRadius +
      (stairHeight * stepFade + creaseHeight * stepFade) * (1 - hollow) +
      0.028 * dishLip -
      hollow * (0.035 + 0.05 * (1 - dishCoord * dishCoord)) +
      0.0022 * hollow * (dishRibs + 0.6 * dishRings);
    const fineGrain = 0.0010 * shellFbm(x, y, z, 22, seed + 21, 3, 0.6) * (1 - hollow) * shell.worn;
    const wear = min(1.2, max(-1.2, 0.5 * shellFbm(x, y, z, 1.9, seed + 30, 3) + 0.9 * (fracTurn - 0.4) * stepFade)) * (1 - hollow);
    return { r: coarseR + fineGrain, wear, hollow };
  };
}

export interface Mesh {
  readonly p: Float32Array;
  readonly w: Float32Array;
  t: Uint32Array;
}

const makeEmptyMesh = (vertexCount: number, triangles: Uint32Array): Mesh => ({
  p: new Float32Array(3 * vertexCount),
  w: new Float32Array(4 * vertexCount),
  t: triangles,
});

function keepTrianglesInMask(triangles: Uint32Array, keptMask: Uint8Array): Uint32Array {
  let outLen = 0;
  const filtered = new Uint32Array(triangles.length);
  for (let i = 0; i < triangles.length; i += 3) {
    if (keptMask[triangles[i]!] && keptMask[triangles[i + 1]!] && keptMask[triangles[i + 2]!]) {
      filtered[outLen++] = triangles[i]!;
      filtered[outLen++] = triangles[i + 1]!;
      filtered[outLen++] = triangles[i + 2]!;
    }
  }
  return filtered.slice(0, outLen);
}

export function whole(shell: ShellRecord, level = 7): Mesh {
  const { v, t } = ico(level);
  const vertCount = v.length / 3;
  const mesh = makeEmptyMesh(vertCount, t);
  const surface = relief(shell);
  for (let i = 0; i < vertCount; i++) {
    const x = v[3 * i]!;
    const y = v[3 * i + 1]!;
    const z = v[3 * i + 2]!;
    const sample = surface(x, y, z);
    mesh.p.set([x * sample.r, y * sample.r, z * sample.r], 3 * i);
    mesh.w.set([sample.wear, sample.hollow, 1, 0], 4 * i);
  }
  return mesh;
}

// source: Cassini oval bifurcation geometry for a dividing shell with fresh carbon leaves closing across the waist.
export function dividing(shell: ShellRecord, level = 7, separation = 0.62): Mesh {
  const { v, t } = ico(level);
  const vertCount = v.length / 3;
  const mesh = makeEmptyMesh(vertCount, t);
  const seed = Math.trunc(shell.seed);
  const surface = relief({ ...shell, face: 0.01 });
  const focus = separation * 1.52;
  for (let i = 0; i < vertCount; i++) {
    const cosTheta = v[3 * i]!;
    const cos2Theta = 2 * cosTheta * cosTheta - 1;
    const cassiniR = sqrt(focus * focus * cos2Theta + sqrt(max(1 - focus ** 4 * (1 - cos2Theta * cos2Theta), 1e-6)));
    const rawPt: Vec3 = [cosTheta * cassiniR, v[3 * i + 1]! * cassiniR, v[3 * i + 2]! * cassiniR];
    const lobeSign = Math.sign(cosTheta);
    const absX = abs(rawPt[0]);
    const lobeNormal = unitVec([rawPt[0] - focus * lobeSign * smoothStep(0, 0.35, absX), rawPt[1], rawPt[2]]);
    const sample = surface(lobeNormal[0], lobeNormal[1], lobeNormal[2]);
    const azimuth = atan2(rawPt[2], rawPt[1]);
    const waistBand = smoothStep(0.62, 0.1, absX);
    const hemEdge = absX - 0.42 - 0.07 * shellFbm(cos(azimuth), sin(azimuth), lobeSign, 1.6, seed + 41, 3);
    const hemLip = 0.035 * smoothStep(0.012, -0.012, hemEdge) * (1 + (hemEdge < 0 ? 0.7 * exp(hemEdge / 0.05) : 0));
    const stretch =
      0.007 *
      sin(azimuth * 23 + 1.2 * shellFbm(cos(azimuth), sin(azimuth), 0, 1.2, seed + 44, 2)) *
      waistBand *
      smoothStep(0, 0.1, absX + 0.05);
    const disp = (sample.r - 1) * (1 - waistBand * 0.8) + hemLip + stretch;
    mesh.p.set(
      [
        0.8 * (rawPt[0] + lobeNormal[0] * disp),
        0.8 * (rawPt[1] + lobeNormal[1] * disp),
        0.8 * (rawPt[2] + lobeNormal[2] * disp),
      ],
      3 * i,
    );
    mesh.w.set([sample.wear * (1 - waistBand) - 0.5 * waistBand, 0, 1, 0.6 * waistBand], 4 * i);
  }
  return mesh;
}

export function broken(
  shell: ShellRecord,
  level = 7,
  leafCount = 5,
  tearWidth = 1.15,
  burstDir: Vec3 = [0.15, -1, 0.35],
): Mesh {
  const seed = Math.trunc(shell.seed);
  const { v, t } = ico(level);
  const vertCount = v.length / 3;
  const burstAxis = unitVec(burstDir);
  const basisA = unitVec(crossVec(burstAxis, [0, 0, 1]));
  const basisB = crossVec(burstAxis, basisA);
  const leafMeshes: Mesh[] = [];

  for (let leaf = 0; leaf < leafCount; leaf++) {
    const surface = relief({ ...shell, seed: seed + 13 * leaf, step: shell.step * 0.8 });
    const mesh = makeEmptyMesh(vertCount, t);
    const kept = new Uint8Array(vertCount);
    for (let i = 0; i < vertCount; i++) {
      const x = v[3 * i]!;
      const y = v[3 * i + 1]!;
      const z = v[3 * i + 2]!;
      const dir: Vec3 = [x, y, z];
      const cosBurst = dotVec(dir, burstAxis);
      const polarAngle = safeAcos(cosBurst);
      const azimuth = atan2(dotVec(dir, basisB), dotVec(dir, basisA));
      const cosAz = cos(azimuth);
      const sinAz = sin(azimuth);
      const leafOffset = leaf * 0.37;
      const jagWave = azimuth * 7 / 6.2832 + 0.35 * shellFbm(cosAz, sinAz, leafOffset, 1.2, seed + 51 + leaf, 2);
      const tearMargin =
        polarAngle -
        (tearWidth * (1 - 0.10 * leaf) * (1 + 0.20 * shellFbm(cosAz, sinAz, leafOffset, 0.9, seed + 50, 2)) +
          0.16 * abs((jagWave - floor(jagWave)) * 2 - 1) -
          0.08 +
          0.025 * shellFbm(x, y, z, 7, seed + 55 + leaf, 3));
      mesh.w[4 * i + 2] = tearMargin * 10;
      mesh.w[4 * i + 3] = 0.9;
      if (!(tearMargin > -0.06)) continue;
      kept[i] = 1;
      const sample = surface(x, y, z);
      const peel = exp(-max(tearMargin, 0) / 0.20);
      const flap = 0.5 + 0.5 * tanh(2.2 * shellFbm(cosAz, sinAz, leafOffset, 1.1, seed + 60 + leaf, 2));
      const outward = unitVec([x - burstAxis[0] * cosBurst, y - burstAxis[1] * cosBurst, z - burstAxis[2] * cosBurst]);
      const curl = peel ** 1.5 * (0.16 + 0.34 * flap);
      const rad = sample.r - 0.075 * leaf + 0.55 * curl;
      mesh.p.set([x * rad + outward[0] * 0.62 * curl, y * rad + outward[1] * 0.62 * curl, z * rad + outward[2] * 0.62 * curl], 3 * i);
      mesh.w[4 * i] = sample.wear;
      mesh.w[4 * i + 1] = leaf ? 0 : sample.hollow;
    }
    mesh.t = keepTrianglesInMask(t, kept);
    leafMeshes.push(mesh);
  }

  const combined: Mesh = {
    p: new Float32Array(3 * vertCount * leafCount),
    w: new Float32Array(4 * vertCount * leafCount),
    t: new Uint32Array(leafMeshes.reduce((acc, m) => acc + m.t.length, 0)),
  };
  let triOffset = 0;
  leafMeshes.forEach((leafMesh, leaf) => {
    combined.p.set(leafMesh.p, 3 * vertCount * leaf);
    combined.w.set(leafMesh.w, 4 * vertCount * leaf);
    combined.t.set(leafMesh.t.map(idx => idx + vertCount * leaf), triOffset);
    triOffset += leafMesh.t.length;
  });
  return combined;
}

export function flake(seed: number, level = 6, angularSize = 0.30, baseShell: ShellRecord = BASE_SHELL): Mesh {
  const { v, t } = ico(level);
  const vertCount = v.length / 3;
  const flakeSeed = 900 + seed;
  const surface = relief({ ...baseShell, seed: flakeSeed });
  const mesh = makeEmptyMesh(vertCount, t);
  const kept = new Uint8Array(vertCount);
  const bend = 1.1 * new PcgGenerator(flakeSeed).gauss();
  for (let i = 0; i < vertCount; i++) {
    const x = v[3 * i]!;
    const y = v[3 * i + 1]!;
    const z = v[3 * i + 2]!;
    const angle = safeAcos(-x);
    mesh.w[4 * i + 2] = -9;
    mesh.w[4 * i + 3] = 1;
    if (angle > 1) continue;
    const azimuth = atan2(z, y);
    const edgeDist =
      angularSize * (1 + 0.20 * shellFbm(cos(azimuth), sin(azimuth), 0, 0.8, flakeSeed, 2)) +
      0.022 * shellFbm(x, y, z, 6, flakeSeed + 1, 4) -
      angle;
    mesh.w[4 * i + 2] = edgeDist * 10;
    if (!(edgeDist > -0.05)) continue;
    kept[i] = 1;
    const sample = surface(x, y, z);
    const py = y * sample.r;
    const pz = z * sample.r;
    mesh.p.set([x * sample.r + 1 + bend * py * py + 0.5 * bend * py * pz, py, pz], 3 * i);
    mesh.w[4 * i] = sample.wear;
  }
  mesh.t = keepTrianglesInMask(t, kept);
  return mesh;
}
