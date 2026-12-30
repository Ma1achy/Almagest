// source: legacy reef-life/reef-life.md, stuff.ts, scenes.ts; Pope & Fry 1997; Mazel 1997; Wangpraseurt et al. 2016; Palmer & Williams 1974; layout.ts
struct ReefLamp {
  posPower: vec4<f32>,
};

struct SmokeVolumeDesc {
  originAtten: vec4<f32>,
  lowPad: vec4<f32>,
  highPad: vec4<f32>,
  gridOff: vec4<u32>,
};

struct ReefFrame {
  eyeTanX: vec4<f32>,
  fwdTanY: vec4<f32>,
  rightWidth: vec4<f32>,
  upHeight: vec4<f32>,
  cameraLens: vec4<f32>,
  sunDay: vec4<f32>,
  waterOptics: vec4<f32>,
  foamBox: vec4<f32>,
  foamExtra: vec4<f32>,
  counts: vec4<u32>,
  sceneCounts: vec4<u32>,
  flags: vec4<u32>,
  kWater: array<vec4<f32>, 4>,
  bWater: array<vec4<f32>, 4>,
  sunSurface: array<vec4<f32>, 4>,
  lampSpec: array<vec4<f32>, 4>,
  filterSpec: array<vec4<f32>, 4>,
  bandToR: array<vec4<f32>, 4>,
  bandToG: array<vec4<f32>, 4>,
  bandToB: array<vec4<f32>, 4>,
  lamps: array<ReefLamp, 4>,
  smokeVols: array<SmokeVolumeDesc, 4>,
};

struct BvhNode {
  minX: f32,
  minY: f32,
  minZ: f32,
  leftOrFirst: u32,
  maxX: f32,
  maxY: f32,
  maxZ: f32,
  countOrRight: i32,
};

struct ReefInstance {
  inv0: vec4<f32>,
  inv1: vec4<f32>,
  inv2: vec4<f32>,
  fwd0: vec4<f32>,
  fwd1: vec4<f32>,
  fwd2: vec4<f32>,
  tintR: f32,
  tintG: f32,
  tintB: f32,
  blasRoot: u32,
};

struct ReefVertex {
  posNx: vec4<f32>,
  nUv: vec4<f32>,
  pigOpen: vec4<f32>,
};

struct ReefTri {
  v0: u32,
  v1: u32,
  v2: u32,
  matIdx: u32,
};

struct ReefMaterial {
  base: array<vec4<f32>, 4>,
  p1: array<vec4<f32>, 4>,
  p2: array<vec4<f32>, 4>,
  fluoEx: array<vec4<f32>, 4>,
  fluoEm: array<vec4<f32>, 4>,
  glow: array<vec4<f32>, 4>,
  optA: vec4<f32>,
  optB: vec4<f32>,
};

@group(0) @binding(0) var<storage, read> frame: ReefFrame;
@group(0) @binding(1) var<storage, read> tlasNodes: array<BvhNode>;
@group(0) @binding(2) var<storage, read> instances: array<ReefInstance>;
@group(0) @binding(3) var<storage, read> blasNodes: array<BvhNode>;
@group(0) @binding(4) var<storage, read> verts: array<ReefVertex>;
@group(0) @binding(5) var<storage, read> tris: array<ReefTri>;
@group(0) @binding(6) var<storage, read> mats: array<ReefMaterial>;
@group(0) @binding(7) var<storage, read> smokeDens: array<f32>;
@group(0) @binding(8) var<storage, read_write> outRgb: array<f32>;

const PI: f32 = 3.14159265;
const TAU: f32 = 6.28318530;
const INF: f32 = 1.0e20;
const EMPTY_ROOT: u32 = 0xffffffffu;

struct Hit {
  t: f32,
  u: f32,
  v: f32,
  instIdx: u32,
  triIdx: u32,
};

fn bandOf(arr: array<vec4<f32>, 4>, idx: u32) -> f32 {
  let v = arr[idx >> 2u];
  let lane = idx & 3u;
  if (lane == 0u) { return v.x; }
  if (lane == 1u) { return v.y; }
  if (lane == 2u) { return v.z; }
  return v.w;
}

fn pcgHash(v: u32) -> u32 {
  let state = v * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn rand01(seed: ptr<function, u32>) -> f32 {
  let s = pcgHash(*seed);
  *seed = s;
  return f32(s & 0x00ffffffu) / 16777216.0;
}

fn hash3(p: vec3<f32>) -> vec3<f32> {
  let q = vec3<f32>(
    dot(p, vec3<f32>(127.1, 311.7, 74.7)),
    dot(p, vec3<f32>(269.5, 183.3, 246.1)),
    dot(p, vec3<f32>(113.5, 271.9, 124.6))
  );
  return fract(sin(q) * 43758.5453123);
}

fn hash31(p: vec3<f32>) -> f32 {
  let h = dot(p, vec3<f32>(127.1, 311.7, 74.7));
  return fract(sin(h) * 43758.5453123);
}

fn vnoise(p: vec3<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let n000 = hash31(i + vec3<f32>(0.0, 0.0, 0.0));
  let n100 = hash31(i + vec3<f32>(1.0, 0.0, 0.0));
  let n010 = hash31(i + vec3<f32>(0.0, 1.0, 0.0));
  let n110 = hash31(i + vec3<f32>(1.0, 1.0, 0.0));
  let n001 = hash31(i + vec3<f32>(0.0, 0.0, 1.0));
  let n101 = hash31(i + vec3<f32>(1.0, 0.0, 1.0));
  let n011 = hash31(i + vec3<f32>(0.0, 1.0, 1.0));
  let n111 = hash31(i + vec3<f32>(1.0, 1.0, 1.0));
  let nx00 = mix(n000, n100, u.x);
  let nx10 = mix(n010, n110, u.x);
  let nx01 = mix(n001, n101, u.x);
  let nx11 = mix(n011, n111, u.x);
  let nxy0 = mix(nx00, nx10, u.y);
  let nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z) * 2.0 - 1.0;
}

fn fbm3(p: vec3<f32>) -> f32 {
  return 0.55 * vnoise(p) + 0.30 * vnoise(p * 2.07 + vec3<f32>(13.1, 7.3, 4.7)) + 0.15 * vnoise(p * 4.21 + vec3<f32>(3.7, 19.2, 11.4));
}

fn worley3(p: vec3<f32>) -> vec4<f32> {
  let i = floor(p);
  let f = fract(p);
  var d1: f32 = 9.0;
  var d2: f32 = 9.0;
  var delta1 = vec3<f32>(0.0);
  for (var z: i32 = -1; z <= 1; z++) {
    for (var y: i32 = -1; y <= 1; y++) {
      for (var x: i32 = -1; x <= 1; x++) {
        let g = vec3<f32>(f32(x), f32(y), f32(z));
        let o = hash3(i + g);
        let r = g + o - f;
        let d = dot(r, r);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          delta1 = r;
        } else if (d < d2) {
          d2 = d;
        }
      }
    }
  }
  return vec4<f32>(sqrt(d1), sqrt(d2) - sqrt(d1), delta1.x, delta1.y);
}

fn makeOrthoBasis(n: vec3<f32>) -> vec3<f32> {
  let up = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 0.0, 1.0), abs(n.z) < 0.9);
  return normalize(cross(up, n));
}

fn safeInv(d: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(
    select(1.0e9, 1.0 / d.x, abs(d.x) > 1.0e-8),
    select(1.0e9, 1.0 / d.y, abs(d.y) > 1.0e-8),
    select(1.0e9, 1.0 / d.z, abs(d.z) > 1.0e-8)
  );
}

fn hitAabb(ro: vec3<f32>, invD: vec3<f32>, bmin: vec3<f32>, bmax: vec3<f32>, maxT: f32) -> f32 {
  let t0 = (bmin - ro) * invD;
  let t1 = (bmax - ro) * invD;
  let tmin = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), max(min(t0.z, t1.z), 0.0001));
  let tmax = min(min(max(t0.x, t1.x), max(t0.y, t1.y)), min(max(t0.z, t1.z), maxT));
  if (tmax >= tmin) {
    return tmin;
  }
  return INF;
}

fn xformInvPoint(inst: ReefInstance, p: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(
    dot(inst.inv0.xyz, p) + inst.inv0.w,
    dot(inst.inv1.xyz, p) + inst.inv1.w,
    dot(inst.inv2.xyz, p) + inst.inv2.w
  );
}

fn xformInvVec(inst: ReefInstance, v: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(
    dot(inst.inv0.xyz, v),
    dot(inst.inv1.xyz, v),
    dot(inst.inv2.xyz, v)
  );
}

fn xformFwdPoint(inst: ReefInstance, p: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(
    dot(inst.fwd0.xyz, p) + inst.fwd0.w,
    dot(inst.fwd1.xyz, p) + inst.fwd1.w,
    dot(inst.fwd2.xyz, p) + inst.fwd2.w
  );
}

fn xformNormal(inst: ReefInstance, n: vec3<f32>) -> vec3<f32> {
  let wn = vec3<f32>(
    inst.inv0.x * n.x + inst.inv1.x * n.y + inst.inv2.x * n.z,
    inst.inv0.y * n.x + inst.inv1.y * n.y + inst.inv2.y * n.z,
    inst.inv0.z * n.x + inst.inv1.z * n.y + inst.inv2.z * n.z
  );
  let l = length(wn);
  return select(vec3<f32>(0.0, 0.0, 1.0), wn / l, l > 1.0e-8);
}

fn traceBlas(
  blasRoot: u32,
  ro: vec3<f32>,
  rd: vec3<f32>,
  maxT: f32,
  anyHit: bool,
  best: ptr<function, Hit>,
  instIdx: u32
) -> bool {
  let invD = safeInv(rd);
  var stack: array<u32, 52>;
  var sp: u32 = 1u;
  stack[0] = blasRoot;
  var curMax = maxT;
  var found = false;

  while (sp > 0u) {
    sp = sp - 1u;
    let node = blasNodes[stack[sp]];
    let bmin = vec3<f32>(node.minX, node.minY, node.minZ);
    let bmax = vec3<f32>(node.maxX, node.maxY, node.maxZ);
    if (hitAabb(ro, invD, bmin, bmax, curMax) >= INF) {
      continue;
    }
    if (node.countOrRight > 0) {
      let first = node.leftOrFirst;
      let cnt = u32(node.countOrRight);
      for (var k: u32 = 0u; k < cnt; k++) {
        let ti = first + k;
        let tri = tris[ti];
        let p0 = verts[tri.v0].posNx.xyz;
        let p1 = verts[tri.v1].posNx.xyz;
        let p2 = verts[tri.v2].posNx.xyz;
        let e1 = p1 - p0;
        let e2 = p2 - p0;
        let h = cross(rd, e2);
        let det = dot(e1, h);
        if (abs(det) < 1.0e-9) {
          continue;
        }
        let invDet = 1.0 / det;
        let s = ro - p0;
        let u = invDet * dot(s, h);
        if (u < 0.0 || u > 1.0) {
          continue;
        }
        let q = cross(s, e1);
        let v = invDet * dot(rd, q);
        if (v < 0.0 || u + v > 1.0) {
          continue;
        }
        let t = invDet * dot(e2, q);
        if (t > 0.00025 && t < curMax) {
          curMax = t;
          (*best).t = t;
          (*best).u = u;
          (*best).v = v;
          (*best).instIdx = instIdx;
          (*best).triIdx = ti;
          found = true;
          if (anyHit) {
            return true;
          }
        }
      }
    } else {
      let leftIdx = node.leftOrFirst;
      let rightIdx = u32(-node.countOrRight);
      let lNode = blasNodes[leftIdx];
      let rNode = blasNodes[rightIdx];
      let dL = hitAabb(ro, invD, vec3<f32>(lNode.minX, lNode.minY, lNode.minZ), vec3<f32>(lNode.maxX, lNode.maxY, lNode.maxZ), curMax);
      let dR = hitAabb(ro, invD, vec3<f32>(rNode.minX, rNode.minY, rNode.minZ), vec3<f32>(rNode.maxX, rNode.maxY, rNode.maxZ), curMax);
      if (dL < dR) {
        if (dR < INF && sp < 52u) { stack[sp] = rightIdx; sp = sp + 1u; }
        if (dL < INF && sp < 52u) { stack[sp] = leftIdx; sp = sp + 1u; }
      } else {
        if (dL < INF && sp < 52u) { stack[sp] = leftIdx; sp = sp + 1u; }
        if (dR < INF && sp < 52u) { stack[sp] = rightIdx; sp = sp + 1u; }
      }
    }
  }
  return found;
}

fn traceScene(ro: vec3<f32>, rd: vec3<f32>, maxT: f32, anyHit: bool) -> Hit {
  var best: Hit;
  best.t = maxT;
  best.u = 0.0;
  best.v = 0.0;
  best.instIdx = 0u;
  best.triIdx = 0u;
  let rootIdx = frame.sceneCounts.x;
  if (rootIdx == EMPTY_ROOT) {
    return best;
  }
  let invD = safeInv(rd);
  var stack: array<u32, 52>;
  var sp: u32 = 1u;
  stack[0] = rootIdx;

  while (sp > 0u) {
    sp = sp - 1u;
    let node = tlasNodes[stack[sp]];
    let bmin = vec3<f32>(node.minX, node.minY, node.minZ);
    let bmax = vec3<f32>(node.maxX, node.maxY, node.maxZ);
    if (hitAabb(ro, invD, bmin, bmax, best.t) >= INF) {
      continue;
    }
    if (node.countOrRight > 0) {
      let first = node.leftOrFirst;
      let cnt = u32(node.countOrRight);
      for (var k: u32 = 0u; k < cnt; k++) {
        let instIdx = first + k;
        let inst = instances[instIdx];
        let localO = xformInvPoint(inst, ro);
        let localD = xformInvVec(inst, rd);
        if (traceBlas(inst.blasRoot, localO, localD, best.t, anyHit, &best, instIdx)) {
          if (anyHit) {
            return best;
          }
        }
      }
    } else {
      let leftIdx = node.leftOrFirst;
      let rightIdx = u32(-node.countOrRight);
      let lNode = tlasNodes[leftIdx];
      let rNode = tlasNodes[rightIdx];
      let dL = hitAabb(ro, invD, vec3<f32>(lNode.minX, lNode.minY, lNode.minZ), vec3<f32>(lNode.maxX, lNode.maxY, lNode.maxZ), best.t);
      let dR = hitAabb(ro, invD, vec3<f32>(rNode.minX, rNode.minY, rNode.minZ), vec3<f32>(rNode.maxX, rNode.maxY, rNode.maxZ), best.t);
      if (dL < dR) {
        if (dR < INF && sp < 52u) { stack[sp] = rightIdx; sp = sp + 1u; }
        if (dL < INF && sp < 52u) { stack[sp] = leftIdx; sp = sp + 1u; }
      } else {
        if (dL < INF && sp < 52u) { stack[sp] = leftIdx; sp = sp + 1u; }
        if (dR < INF && sp < 52u) { stack[sp] = rightIdx; sp = sp + 1u; }
      }
    }
  }
  return best;
}

fn waveNormal(xy: vec2<f32>, wind: f32) -> vec3<f32> {
  let amp = clamp(wind * 0.028, 0.015, 0.24);
  let p1 = xy * 0.95;
  let p2 = vec2<f32>(xy.x * 0.7 - xy.y * 0.7, xy.x * 0.7 + xy.y * 0.7) * 2.3;
  let p3 = xy * 6.2;
  let gx = amp * (0.55 * cos(p1.x * 1.4 + p1.y * 0.5) + 0.30 * cos(p2.x * 1.9) + 0.15 * vnoise(vec3<f32>(p3.x, p3.y, 1.3)));
  let gy = amp * (0.45 * cos(p1.y * 1.6 - p1.x * 0.4) + 0.25 * sin(p2.y * 2.1) + 0.15 * vnoise(vec3<f32>(p3.x, p3.y, 5.7)));
  return normalize(vec3<f32>(gx, gy, -1.0));
}

fn causticFactor(p: vec3<f32>, sunDir: vec3<f32>, wind: f32) -> f32 {
  let depth = max(0.05, -p.z);
  if (depth > 22.0 || wind < 0.05) {
    return 1.0;
  }
  let sx = p.x + depth * sunDir.x / max(0.25, sunDir.z);
  let sy = p.y + depth * sunDir.y / max(0.25, sunDir.z);
  let w1 = worley3(vec3<f32>(sx * 1.05, sy * 1.05, 0.45));
  let w2 = worley3(vec3<f32>(sx * 1.75 + 4.1, sy * 1.75 - 2.3, 1.8));
  let ridge1 = smoothstep(0.22, 0.0, w1.y);
  let ridge2 = smoothstep(0.26, 0.0, w2.y);
  let net = pow(clamp(0.68 * ridge1 + 0.52 * ridge2, 0.0, 1.0), 1.65);
  let strength = exp(-depth / 8.5) * smoothstep(0.0, 0.6, depth) * clamp(wind / 4.0, 0.35, 1.3);
  return 1.0 + strength * (1.25 * net - 0.18);
}

fn sampleSmokeRaw(volIdx: u32, p: vec3<f32>) -> f32 {
  let desc = frame.smokeVols[volIdx];
  let rel = p - desc.originAtten.xyz;
  let lo = desc.lowPad.xyz;
  let hi = desc.highPad.xyz;
  let uvw = (rel - lo) / max(hi - lo, vec3<f32>(1.0e-5));
  if (uvw.x <= 0.0 || uvw.x >= 1.0 || uvw.y <= 0.0 || uvw.y >= 1.0 || uvw.z <= 0.0 || uvw.z >= 1.0) {
    return 0.0;
  }
  let nx = desc.gridOff.x;
  let ny = desc.gridOff.y;
  let nz = desc.gridOff.z;
  let off = desc.gridOff.w;
  let fx = uvw.x * f32(nx) - 0.5;
  let fy = uvw.y * f32(ny) - 0.5;
  let fz = uvw.z * f32(nz) - 0.5;
  let ix0 = u32(clamp(floor(fx), 0.0, f32(nx - 1u)));
  let iy0 = u32(clamp(floor(fy), 0.0, f32(ny - 1u)));
  let iz0 = u32(clamp(floor(fz), 0.0, f32(nz - 1u)));
  let ix1 = min(nx - 1u, ix0 + 1u);
  let iy1 = min(ny - 1u, iy0 + 1u);
  let iz1 = min(nz - 1u, iz0 + 1u);
  let tx = clamp(fx - f32(ix0), 0.0, 1.0);
  let ty = clamp(fy - f32(iy0), 0.0, 1.0);
  let tz = clamp(fz - f32(iz0), 0.0, 1.0);
  let d000 = smokeDens[off + (iz0 * ny + iy0) * nx + ix0];
  let d100 = smokeDens[off + (iz0 * ny + iy0) * nx + ix1];
  let d010 = smokeDens[off + (iz0 * ny + iy1) * nx + ix0];
  let d110 = smokeDens[off + (iz0 * ny + iy1) * nx + ix1];
  let d001 = smokeDens[off + (iz1 * ny + iy0) * nx + ix0];
  let d101 = smokeDens[off + (iz1 * ny + iy0) * nx + ix1];
  let d011 = smokeDens[off + (iz1 * ny + iy1) * nx + ix0];
  let d111 = smokeDens[off + (iz1 * ny + iy1) * nx + ix1];
  let dx00 = mix(d000, d100, tx);
  let dx10 = mix(d010, d110, tx);
  let dx01 = mix(d001, d101, tx);
  let dx11 = mix(d011, d111, tx);
  let dxy0 = mix(dx00, dx10, ty);
  let dxy1 = mix(dx01, dx11, ty);
  return mix(dxy0, dxy1, tz);
}

fn sampleSmokeVolume(volIdx: u32, p: vec3<f32>) -> f32 {
  let base = sampleSmokeRaw(volIdx, p);
  if (base <= 1.0e-5) {
    return 0.0;
  }
  let rel = p - frame.smokeVols[volIdx].originAtten.xyz;
  let edgeSoft = smoothstep(0.0, 0.35, base);
  let swirl = 0.72 + 0.38 * vnoise(rel * 3.4 + vec3<f32>(0.0, 0.0, -rel.z * 0.55)) + 0.22 * vnoise(rel * 7.6);
  return max(0.0, base * mix(0.45, max(0.08, swirl), edgeSoft));
}

fn smokeTauSegment(ro: vec3<f32>, rd: vec3<f32>, maxT: f32) -> f32 {
  let nVol = frame.sceneCounts.w;
  if (nVol == 0u) {
    return 0.0;
  }
  let invD = safeInv(rd);
  var tau: f32 = 0.0;
  for (var vi: u32 = 0u; vi < nVol; vi++) {
    let desc = frame.smokeVols[vi];
    let bmin = desc.originAtten.xyz + desc.lowPad.xyz;
    let bmax = desc.originAtten.xyz + desc.highPad.xyz;
    let t0v = (bmin - ro) * invD;
    let t1v = (bmax - ro) * invD;
    let tEnter = max(max(min(t0v.x, t1v.x), min(t0v.y, t1v.y)), max(min(t0v.z, t1v.z), 0.01));
    let tExit = min(min(max(t0v.x, t1v.x), max(t0v.y, t1v.y)), min(max(t0v.z, t1v.z), maxT));
    if (tExit <= tEnter) {
      continue;
    }
    let atten = desc.originAtten.w;
    let steps: u32 = 12u;
    let dt = (tExit - tEnter) / f32(steps);
    for (var s: u32 = 0u; s < steps; s++) {
      let p = ro + rd * (tEnter + (f32(s) + 0.5) * dt);
      tau = tau + sampleSmokeRaw(vi, p) * atten * dt;
      if (tau > 9.0) {
        return 9.0;
      }
    }
  }
  return tau;
}

fn evalSurfFoam(ro: vec3<f32>, rd: vec3<f32>, maxT: f32, rng: ptr<function, u32>) -> vec2<f32> {
  let reach = frame.foamBox.w;
  let thick = frame.foamExtra.x;
  if (reach <= 0.01 || thick <= 0.01) {
    return vec2<f32>(0.0, 1.0);
  }
  let orig = frame.foamBox.xyz;
  let invD = safeInv(rd);
  let bmin = vec3<f32>(orig.x - reach * 1.3, orig.y - reach * 1.8, -thick * 1.5);
  let bmax = vec3<f32>(orig.x + reach * 1.6, orig.y + reach * 1.8, 0.0);
  let t0v = (bmin - ro) * invD;
  let t1v = (bmax - ro) * invD;
  let tEnter = max(max(min(t0v.x, t1v.x), min(t0v.y, t1v.y)), max(min(t0v.z, t1v.z), 0.05));
  let tExit = min(min(max(t0v.x, t1v.x), max(t0v.y, t1v.y)), min(max(t0v.z, t1v.z), maxT));
  if (tExit <= tEnter) {
    return vec2<f32>(0.0, 1.0);
  }
  let steps: u32 = 20u;
  let dt = (tExit - tEnter) / f32(steps);
  var trans: f32 = 1.0;
  var scatter: f32 = 0.0;
  let jit = rand01(rng);
  for (var s: u32 = 0u; s < steps; s++) {
    let t = tEnter + (f32(s) + jit) * dt;
    let p = ro + rd * t;
    let depth = -p.z;
    let horiz = length((p.xy - orig.xy) / vec2<f32>(reach, reach * 1.4));
    let curl = fbm3(p * 0.85 + vec3<f32>(0.0, 0.0, 1.2)) + 0.45 * fbm3(p * 2.7);
    let edge = smoothstep(1.25, 0.25, horiz + 0.35 * curl) * smoothstep(thick * (1.0 + 0.45 * curl), 0.0, depth);
    let dens = max(0.0, edge * (0.6 + 0.7 * curl)) * 1.8;
    if (dens > 0.002) {
      let stepT = exp(-dens * dt);
      let lit = exp(-0.35 * depth) * (0.72 + 0.28 * clamp(curl, 0.0, 1.0));
      scatter = scatter + trans * (1.0 - stepT) * lit;
      trans = trans * stepT;
      if (trans < 0.02) {
        break;
      }
    }
  }
  return vec2<f32>(scatter, trans);
}

fn perturbNormalSkin(
  skin: i32,
  fine: f32,
  bump: f32,
  wp: vec3<f32>,
  uv: vec2<f32>,
  nIn: vec3<f32>,
  aoMod: ptr<function, f32>,
  mirrorMod: ptr<function, f32>
) -> vec3<f32> {
  *aoMod = 1.0;
  *mirrorMod = 1.0;
  if (bump <= 0.005 || fine <= 0.0) {
    return nIn;
  }
  let t1 = makeOrthoBasis(nIn);
  let t2 = cross(nIn, t1);
  if (skin == 4) {
    // source: legacy reef-life/reef-life.md skin 4 coral polyp cups as 3D Voronoi relief
    let q = wp * fine;
    let w = worley3(q);
    let wall = smoothstep(0.02, 0.16, w.y);
    let cupDepth = smoothstep(0.42, 0.06, w.x);
    *aoMod = 0.62 + 0.38 * (1.0 - 0.55 * cupDepth) * (0.72 + 0.28 * wall);
    let g = vec3<f32>(w.z, w.w, vnoise(q * 1.7) * 0.35);
    let proj1 = dot(g, t1);
    let proj2 = dot(g, t2);
    let str = bump * 0.62 * (0.45 + 0.55 * (1.0 - wall));
    return normalize(nIn + t1 * (proj1 * str) + t2 * (proj2 * str));
  }
  if (skin == 1) {
    // source: legacy reef-life/swim.ts skin 1 overlapping fish scales
    let su = uv.x;
    let sv = uv.y + 0.5 * floor(su);
    let fu = fract(su) - 0.5;
    let fv = fract(sv) - 0.5;
    let r = sqrt(fu * fu + fv * fv);
    let rim = smoothstep(0.38, 0.52, r);
    *aoMod = 0.88 + 0.12 * (1.0 - rim);
    *mirrorMod = 0.85 + 0.35 * (1.0 - rim);
    let str = bump * 0.22;
    return normalize(nIn + t1 * (fu * str) + t2 * (fv * str));
  }
  if (skin == 3) {
    // source: legacy reef-life/weed.ts skin 3 ribbed blades and fin rays
    let rib = sin(uv.x * fine * PI);
    let ribG = cos(uv.x * fine * PI);
    *aoMod = 0.90 + 0.10 * rib;
    return normalize(nIn + t1 * (ribG * bump * 0.18));
  }
  if (skin == 5) {
    // source: legacy reef-life/zone.ts skin 5 carbonate sand grains
    let q = wp * min(fine, 220.0);
    let n1 = vnoise(q);
    let n2 = vnoise(q + vec3<f32>(17.3, 9.1, 4.2));
    *aoMod = 0.90 + 0.12 * n1;
    let str = bump * 0.35;
    return normalize(nIn + t1 * (n1 * str) + t2 * (n2 * str));
  }
  if (skin == 2) {
    // source: legacy reef-life/coral.ts skin 2 turf and coralline crust
    let f = min(fine, 180.0);
    let q = wp * f;
    let n1 = fbm3(q);
    let n2 = fbm3(q + vec3<f32>(7.1, 13.7, 5.3));
    *aoMod = 0.78 + 0.24 * n1;
    let str = bump * 0.45;
    return normalize(nIn + t1 * (n1 * str) + t2 * (n2 * str));
  }
  let f = min(fine, 260.0);
  let q = wp * f;
  let n1 = vnoise(q);
  let n2 = vnoise(q + vec3<f32>(11.2, 3.7, 8.9));
  let str = bump * 0.28;
  return normalize(nIn + t1 * (n1 * str) + t2 * (n2 * str));
}

fn sampleWaterSunbeams(
  ro: vec3<f32>,
  rd: vec3<f32>,
  dist: f32,
  sunDir: vec3<f32>,
  volSteps: u32,
  jit: f32,
  rad: ptr<function, array<f32, 16>>,
  beta: ptr<function, array<f32, 16>>
) {
  let cosSun = dot(rd, sunDir);
  let fwdPhase = 0.56 + 0.44 * pow(max(0.0, cosSun), 3.0) + 1.15 * pow(max(0.0, cosSun), 16.0);
  let eyeDepth = max(0.05, -ro.z);
  let marchDist = min(dist, 24.0);

  if (volSteps > 0u && marchDist > 0.25) {
    let dt = marchDist / f32(volSteps);
    for (var s: u32 = 0u; s < volSteps; s++) {
      let t = (f32(s) + jit) * dt;
      let p = ro + rd * t;
      let pDepth = max(0.05, -p.z);
      let sh = traceScene(p, sunDir, 28.0, true);
      let litShare = select(0.24, 1.15, sh.t >= 27.5);
      for (var b: u32 = 0u; b < 16u; b++) {
        let k = bandOf(frame.kWater, b);
        let bw = bandOf(frame.bWater, b);
        let surfSun = bandOf(frame.sunSurface, b);
        let pathSun = pDepth / max(0.28, sunDir.z);
        let stepIn = surfSun * bw * exp(-k * (pathSun + t)) * dt * fwdPhase * litShare;
        (*rad)[b] = (*rad)[b] + (*beta)[b] * stepIn;
      }
    }
    if (dist > marchDist) {
      let rem = dist - marchDist;
      let startDepth = max(0.05, -(ro.z + rd.z * marchDist));
      for (var b: u32 = 0u; b < 16u; b++) {
        let k = bandOf(frame.kWater, b);
        let bw = bandOf(frame.bWater, b);
        let surfSun = bandOf(frame.sunSurface, b);
        let alpha = k * (1.0 - rd.z);
        let integral = select(
          rem * exp(-k * startDepth),
          exp(-k * startDepth) * (1.0 - exp(-alpha * rem)) / alpha,
          abs(alpha) > 1.0e-4
        );
        let tailIn = surfSun * bw * exp(-k * marchDist) * integral * fwdPhase * 0.92;
        (*rad)[b] = (*rad)[b] + (*beta)[b] * tailIn;
      }
    }
  } else {
    for (var b: u32 = 0u; b < 16u; b++) {
      let k = bandOf(frame.kWater, b);
      let bw = bandOf(frame.bWater, b);
      let surfSun = bandOf(frame.sunSurface, b);
      let alpha = k * (1.0 - rd.z);
      let integral = select(
        dist * exp(-k * eyeDepth),
        exp(-k * eyeDepth) * (1.0 - exp(-alpha * dist)) / alpha,
        abs(alpha) > 1.0e-4
      );
      let veil = surfSun * bw * integral * fwdPhase * 1.05;
      (*rad)[b] = (*rad)[b] + (*beta)[b] * veil;
    }
  }
}

fn evalWaterMiss(
  ro: vec3<f32>,
  rd: vec3<f32>,
  volSteps: u32,
  jit: f32,
  outRad: ptr<function, array<f32, 16>>
) {
  let dayScale = frame.sunDay.w;
  let isIr = frame.flags.z != 0u;
  let isDark = frame.flags.w != 0u;
  for (var b: u32 = 0u; b < 16u; b++) {
    (*outRad)[b] = 0.0;
  }
  if (dayScale <= 0.001 || isIr || isDark) {
    let nLamps = frame.sceneCounts.z;
    if (!isIr && nLamps > 0u) {
      let camFwd = normalize(frame.fwdTanY.xyz);
      let maxD: f32 = 12.0;
      let steps: u32 = 6u;
      let dt = maxD / f32(steps);
      for (var s: u32 = 0u; s < steps; s++) {
        let t = 0.25 + (f32(s) + jit) * dt;
        let p = ro + rd * t;
        for (var li: u32 = 0u; li < nLamps; li++) {
          let lp = frame.lamps[li].posPower.xyz;
          let pw = frame.lamps[li].posPower.w;
          let fromL = p - lp;
          let dL = length(fromL);
          let beam = smoothstep(0.05, 0.55, dot(fromL / max(0.001, dL), camFwd));
          if (beam <= 0.001) {
            continue;
          }
          let geom = pw * beam * dt / (4.0 * PI * (dL * dL + 0.35));
          for (var b: u32 = 0u; b < 16u; b++) {
            let bw = bandOf(frame.bWater, b);
            let k = bandOf(frame.kWater, b);
            let lampS = bandOf(frame.lampSpec, b);
            (*outRad)[b] = (*outRad)[b] + lampS * bw * exp(-k * (t + dL)) * geom;
          }
        }
      }
    }
    return;
  }
  let sunDir = normalize(frame.sunDay.xyz);
  let wind = frame.waterOptics.w;
  let eyeDepth = max(0.05, -ro.z);
  let rayLen = select(180.0, min(180.0, eyeDepth / max(1.0e-4, rd.z)), rd.z > 1.0e-4);
  let hitsSurface = rd.z > 0.005 && rayLen < 179.0;
  var fresnel: f32 = 1.0;
  var insideSnell = false;
  var skySun: f32 = 0.0;
  var skyLift: f32 = 0.0;
  var waveTex: f32 = 0.0;
  if (hitsSurface) {
    let surfP = ro + rd * rayLen;
    let wn = waveNormal(surfP.xy, wind);
    let cosI = clamp(dot(-rd, wn), 0.0, 1.0);
    let sinT2 = (1.333 * 1.333) * (1.0 - cosI * cosI);
    insideSnell = sinT2 < 0.995;
    if (insideSnell) {
      let cosT = sqrt(max(0.0, 1.0 - sinT2));
      let r1 = (1.333 * cosI - cosT) / max(0.001, 1.333 * cosI + cosT);
      let r2 = (cosI - 1.333 * cosT) / max(0.001, cosI + 1.333 * cosT);
      fresnel = clamp(0.5 * (r1 * r1 + r2 * r2), 0.02, 1.0);
      let skyDir = normalize(1.333 * rd + (1.333 * cosI - cosT) * wn);
      skySun = max(0.0, dot(skyDir, sunDir));
      skyLift = 0.45 + 0.95 * clamp(skyDir.z, 0.0, 1.0);
    }
    waveTex = vnoise(vec3<f32>(surfP.xy * 1.8, 2.0));
  }
  let sunDisc = smoothstep(0.996, 0.9995, skySun) * 9.0 + pow(skySun, 24.0) * 1.2;

  var unitBeta: array<f32, 16>;
  for (var b: u32 = 0u; b < 16u; b++) { unitBeta[b] = 1.0; }
  sampleWaterSunbeams(ro, rd, rayLen, sunDir, volSteps, jit, outRad, &unitBeta);

  if (hitsSurface) {
    for (var b: u32 = 0u; b < 16u; b++) {
      let k = bandOf(frame.kWater, b);
      let bw = bandOf(frame.bWater, b);
      let surfSun = bandOf(frame.sunSurface, b);
      let pathT = exp(-k * rayLen);
      let blueTint = 1.22 - 0.50 * (f32(b) / 15.0);
      let skyRad = select(0.0, (1.0 - fresnel) * surfSun * (0.48 * skyLift * blueTint + sunDisc), insideSnell);
      let tirRad = fresnel * surfSun * exp(-k * eyeDepth * 1.15) * (bw / max(0.03, k * 1.5)) * (0.85 + 0.35 * waveTex);
      (*outRad)[b] = (*outRad)[b] + (skyRad + tirRad) * pathT;
    }
  }
}

fn addWaterVeil(
  ro: vec3<f32>,
  rd: vec3<f32>,
  dist: f32,
  sunDir: vec3<f32>,
  volSteps: u32,
  isPrimary: bool,
  jit: f32,
  rad: ptr<function, array<f32, 16>>,
  beta: ptr<function, array<f32, 16>>
) {
  let dayScale = frame.sunDay.w;
  let isIr = frame.flags.z != 0u;
  if (isIr) {
    return;
  }
  if (dayScale > 0.001) {
    sampleWaterSunbeams(ro, rd, dist, sunDir, volSteps, jit, rad, beta);
  }
  let nLamps = frame.sceneCounts.z;
  if (isPrimary && nLamps > 0u && dist > 0.15) {
    let camFwd = normalize(frame.fwdTanY.xyz);
    let maxD = min(dist, 12.0);
    let steps: u32 = 4u;
    let dt = maxD / f32(steps);
    for (var s: u32 = 0u; s < steps; s++) {
      let t = (f32(s) + jit) * dt;
      let p = ro + rd * t;
      for (var li: u32 = 0u; li < nLamps; li++) {
        let lp = frame.lamps[li].posPower.xyz;
        let pw = frame.lamps[li].posPower.w;
        let fromL = p - lp;
        let dL = length(fromL);
        let beam = smoothstep(0.05, 0.55, dot(fromL / max(0.001, dL), camFwd));
        if (beam <= 0.001) {
          continue;
        }
        let geom = pw * beam * dt / (4.0 * PI * (dL * dL + 0.35));
        for (var b: u32 = 0u; b < 16u; b++) {
          let bw = bandOf(frame.bWater, b);
          let k = bandOf(frame.kWater, b);
          let lampS = bandOf(frame.lampSpec, b);
          (*rad)[b] = (*rad)[b] + (*beta)[b] * lampS * bw * exp(-k * (t + dL)) * geom;
        }
      }
    }
  }
  for (var b: u32 = 0u; b < 16u; b++) {
    let k = bandOf(frame.kWater, b);
    (*beta)[b] = (*beta)[b] * exp(-k * dist);
  }
}

fn evalInfraredBackscatter(ro: vec3<f32>, rd: vec3<f32>, dist: f32, jit: f32) -> f32 {
  // source: Palmer & Williams 1974 pure water 800 nm absorption ~2.07/m with dive-lamp single scatter
  let nLamps = frame.sceneCounts.z;
  if (nLamps == 0u) {
    return 0.0;
  }
  let maxD = min(dist, 4.5);
  let steps: u32 = 6u;
  let dt = maxD / f32(steps);
  var acc: f32 = 0.0;
  for (var s: u32 = 0u; s < steps; s++) {
    let t = (f32(s) + jit) * dt;
    let p = ro + rd * t;
    let attEye = exp(-2.07 * t);
    for (var li: u32 = 0u; li < nLamps; li++) {
      let lp = frame.lamps[li].posPower.xyz;
      let pw = frame.lamps[li].posPower.w;
      let dL = length(p - lp);
      acc = acc + pw * attEye * exp(-2.07 * dL) / (dL * dL + 0.16) * dt;
    }
  }
  return acc * 0.00024;
}

fn cosineHemi(n: vec3<f32>, u1: f32, u2: f32) -> vec3<f32> {
  let r = sqrt(clamp(u1, 0.0, 1.0));
  let phi = TAU * u2;
  let x = r * cos(phi);
  let y = r * sin(phi);
  let z = sqrt(max(0.0, 1.0 - clamp(u1, 0.0, 1.0)));
  let t1 = makeOrthoBasis(n);
  let t2 = cross(n, t1);
  return normalize(t1 * x + t2 * y + n * z);
}

fn tracePath(
  ro0: vec3<f32>,
  rd0: vec3<f32>,
  sampleIdx: u32,
  rotA: f32,
  rotB: f32,
  rng: ptr<function, u32>,
  outDepth: ptr<function, f32>
) -> vec3<f32> {
  var ro = ro0;
  var rd = rd0;
  let sunDir = normalize(frame.sunDay.xyz);
  let dayScale = frame.sunDay.w;
  let wind = frame.waterOptics.w;
  let isBlue = frame.flags.x != 0u;
  let isIr = frame.flags.z != 0u;
  let isDark = frame.flags.w != 0u;
  let maxBounces = frame.sceneCounts.y;
  let nLamps = frame.sceneCounts.z;
  let nVol = frame.sceneCounts.w;
  let volSteps = u32(frame.foamExtra.y + 0.5);

  var rad: array<f32, 16>;
  var beta: array<f32, 16>;
  for (var b: u32 = 0u; b < 16u; b++) {
    rad[b] = 0.0;
    beta[b] = 1.0;
  }
  var irRad: f32 = 0.0;
  var irBeta: f32 = 1.0;
  *outDepth = INF;

  let qJit = fract(rotA + f32(sampleIdx) * 0.75487766);

  for (var bounce: u32 = 0u; bounce <= maxBounces; bounce++) {
    let hit = traceScene(ro, rd, 180.0, false);
    let tHit = hit.t;
    if (bounce == 0u && tHit < 179.0) {
      *outDepth = tHit;
    }

    if (bounce == 0u && frame.foamBox.w > 0.01 && dayScale > 0.001) {
      let foam = evalSurfFoam(ro, rd, min(tHit, 26.0), rng);
      if (foam.y < 0.998) {
        for (var b: u32 = 0u; b < 16u; b++) {
          let surfSun = bandOf(frame.sunSurface, b);
          rad[b] = rad[b] + beta[b] * surfSun * foam.x * 0.42;
          beta[b] = beta[b] * foam.y;
        }
      }
    }

    if (nVol > 0u && bounce == 0u) {
      let invD = safeInv(rd);
      var smokeTrans: f32 = 1.0;
      var smokeLight: array<f32, 16>;
      for (var b: u32 = 0u; b < 16u; b++) { smokeLight[b] = 0.0; }
      for (var vi: u32 = 0u; vi < nVol; vi++) {
        let desc = frame.smokeVols[vi];
        let bmin = desc.originAtten.xyz + desc.lowPad.xyz;
        let bmax = desc.originAtten.xyz + desc.highPad.xyz;
        let t0v = (bmin - ro) * invD;
        let t1v = (bmax - ro) * invD;
        let tEnter = max(max(min(t0v.x, t1v.x), min(t0v.y, t1v.y)), max(min(t0v.z, t1v.z), 0.05));
        let tExit = min(min(max(t0v.x, t1v.x), max(t0v.y, t1v.y)), min(max(t0v.z, t1v.z), min(tHit, 24.0)));
        if (tExit <= tEnter) {
          continue;
        }
        let atten = desc.originAtten.w;
        let steps: u32 = 28u;
        let dt = (tExit - tEnter) / f32(steps);
        for (var s: u32 = 0u; s < steps; s++) {
          let t = tEnter + (f32(s) + qJit) * dt;
          let p = ro + rd * t;
          let dens = sampleSmokeVolume(vi, p);
          if (dens > 1.0e-4) {
            let stepT = exp(-dens * atten * dt);
            let alpha = 1.0 - stepT;
            let scatterPhase: f32 = 0.024 / (4.0 * PI);
            for (var li: u32 = 0u; li < nLamps; li++) {
              let lp = frame.lamps[li].posPower.xyz;
              let pw = frame.lamps[li].posPower.w;
              let toL = lp - p;
              let dL = length(toL);
              let lDir = toL / max(0.01, dL);
              let lTau = sampleSmokeRaw(vi, p + lDir * 0.08) * atten * 0.12
                + sampleSmokeRaw(vi, p + lDir * 0.24) * atten * 0.24
                + sampleSmokeRaw(vi, p + lDir * 0.50) * atten * 0.36;
              let geom = pw * exp(-lTau) / (dL * dL + 0.16);
              for (var b: u32 = 0u; b < 16u; b++) {
                let k = bandOf(frame.kWater, b);
                let lampS = bandOf(frame.lampSpec, b);
                smokeLight[b] = smokeLight[b] + smokeTrans * alpha * scatterPhase * lampS * geom * exp(-k * (t + dL));
              }
            }
            smokeTrans = smokeTrans * stepT;
            if (smokeTrans < 0.002) {
              smokeTrans = 0.0;
              break;
            }
          }
        }
      }
      if (smokeTrans < 0.999) {
        for (var b: u32 = 0u; b < 16u; b++) {
          rad[b] = rad[b] + beta[b] * smokeLight[b];
          beta[b] = beta[b] * smokeTrans;
        }
        if (smokeTrans <= 0.003) {
          break;
        }
      }
    }

    if (tHit >= 179.0) {
      if (isIr) {
        if (bounce == 0u) {
          irRad = irRad + irBeta * evalInfraredBackscatter(ro, rd, 4.5, qJit);
        }
      } else {
        var missRad: array<f32, 16>;
        evalWaterMiss(ro, rd, select(0u, volSteps, bounce == 0u), qJit, &missRad);
        for (var b: u32 = 0u; b < 16u; b++) {
          rad[b] = rad[b] + beta[b] * missRad[b];
        }
      }
      break;
    }

    if (isIr) {
      if (bounce == 0u) {
        irRad = irRad + irBeta * evalInfraredBackscatter(ro, rd, tHit, qJit);
      }
      irBeta = irBeta * exp(-2.07 * tHit);
    } else {
      addWaterVeil(ro, rd, tHit, sunDir, select(0u, volSteps, bounce == 0u), bounce == 0u, qJit, &rad, &beta);
    }

    let tri = tris[hit.triIdx];
    let v0 = verts[tri.v0];
    let v1 = verts[tri.v1];
    let v2 = verts[tri.v2];
    let mat = mats[tri.matIdx];
    let inst = instances[hit.instIdx];

    let w1 = hit.u;
    let w2 = hit.v;
    let w0 = 1.0 - w1 - w2;

    let lp = v0.posNx.xyz * w0 + v1.posNx.xyz * w1 + v2.posNx.xyz * w2;
    let ln = normalize(vec3<f32>(
      v0.posNx.w * w0 + v1.posNx.w * w1 + v2.posNx.w * w2,
      v0.nUv.x * w0 + v1.nUv.x * w1 + v2.nUv.x * w2,
      v0.nUv.y * w0 + v1.nUv.y * w1 + v2.nUv.y * w2
    ));
    let uv = v0.nUv.zw * w0 + v1.nUv.zw * w1 + v2.nUv.zw * w2;
    let pig = v0.pigOpen.xyz * w0 + v1.pigOpen.xyz * w1 + v2.pigOpen.xyz * w2;
    let c0 = pig.x * inst.tintR;
    let c1 = pig.y * inst.tintG;
    let c2 = pig.z * inst.tintB;

    let wp = xformFwdPoint(inst, lp);
    var wn = xformNormal(inst, ln);
    let frontFace = dot(wn, rd) < 0.0;
    if (!frontFace) {
      wn = -wn;
    }

    let thin = mat.optA.x;
    let mfp = mat.optA.y;
    let mirror = mat.optA.z;
    let rough = mat.optA.w;
    let f0 = mat.optB.x;
    let bump = mat.optB.y;
    let fine = mat.optB.z;
    let skin = i32(mat.optB.w + 0.5);

    var aoMod: f32 = 1.0;
    var mirrorMod: f32 = 1.0;
    let N = perturbNormalSkin(skin, fine, bump, wp, uv, wn, &aoMod, &mirrorMod);
    let V = -rd;
    let nDotV = max(0.02, dot(N, V));

    if (isIr) {
      let baseIr = bandOf(mat.base, 15u);
      let p1Ir = bandOf(mat.p1, 15u);
      let reflIr = clamp(baseIr * exp(-0.08 * c0 * p1Ir) * aoMod, 0.08, 0.92);
      var lIr: f32 = 0.0;
      for (var li: u32 = 0u; li < nLamps; li++) {
        let lpW = frame.lamps[li].posPower.xyz;
        let pw = frame.lamps[li].posPower.w;
        let toL = lpW - wp;
        let dL = length(toL);
        let lDir = toL / max(0.001, dL);
        let ndl = max(0.0, dot(N, lDir));
        if (ndl > 0.001) {
          let sh = traceScene(wp + wn * 0.002, lDir, dL - 0.01, true);
          if (sh.t >= dL - 0.015) {
            lIr = lIr + pw * exp(-2.07 * dL) * ndl / (dL * dL + 0.42);
          }
        }
      }
      irRad = irRad + irBeta * reflIr * lIr * 0.42;
      irBeta = irBeta * reflIr * 0.35;
      ro = wp + wn * 0.0025;
      rd = cosineHemi(N, rand01(rng), rand01(rng));
      continue;
    }

    // source: Enriquez et al. 2005 double-pass coral pigment reflectance; legacy reef-life/stuff.ts thin transmittance
    let diffScale = (1.0 - 0.75 * thin) * (1.0 - mirror) * aoMod;
    let transScale = thin * (1.0 - mirror);
    var refl: array<f32, 16>;
    var transCol: array<f32, 16>;
    var incident: array<f32, 16>;
    var reflSum: f32 = 0.0;
    var transSum: f32 = 0.0;
    for (var b: u32 = 0u; b < 16u; b++) {
      let baseB = bandOf(mat.base, b);
      let p1B = bandOf(mat.p1, b);
      let p2B = bandOf(mat.p2, b);
      let od = c0 * p1B + c1 * p2B;
      var rv = clamp(baseB * exp(-od) * diffScale, 0.0, 0.96);
      var tv = clamp(transScale * exp(-0.5 * od), 0.0, 0.94);
      let sumRT = rv + tv;
      if (sumRT > 0.96) {
        let cap = 0.96 / sumRT;
        rv = rv * cap;
        tv = tv * cap;
      }
      refl[b] = rv;
      transCol[b] = tv;
      reflSum = reflSum + rv;
      transSum = transSum + tv;
      incident[b] = 0.0;
    }

    for (var b: u32 = 0u; b < 16u; b++) {
      let gB = bandOf(mat.glow, b);
      if (gB > 0.0) {
        rad[b] = rad[b] + beta[b] * gB * max(0.0, c2);
      }
    }

    let rayEps = 2.0e-4 * (1.0 + tHit * 0.04);

    if (dayScale > 0.001) {
      let depthM = max(0.05, -wp.z);
      let rawNdl = dot(N, sunDir);
      let wrap = clamp(mfp * 140.0, 0.0, 0.28);
      let ndl = max(0.0, (rawNdl + wrap) / (1.0 + wrap));
      let backNdl = select(0.0, max(0.0, -rawNdl), thin > 0.001);
      if (ndl > 0.001 || backNdl > 0.001) {
        let shadowOrig = wp + select(-wn, wn, rawNdl >= 0.0) * rayEps;
        let sh = traceScene(shadowOrig, sunDir, 60.0, true);
        let inSun = sh.t >= 59.5;
        let sunTrans = select(0.0, exp(-smokeTauSegment(shadowOrig, sunDir, 12.0)), inSun);
        if (sunTrans > 0.005) {
          let caus = causticFactor(wp, sunDir, wind);
          let pathSun = depthM / max(0.28, sunDir.z);
          let halfV = normalize(sunDir + V);
          let ndh = max(0.0, dot(N, halfV));
          let specExp = mix(96.0, 6.0, rough * rough);
          let fres = f0 + (1.0 - f0) * pow(1.0 - max(0.0, dot(V, halfV)), 5.0);
          let specAmt = (fres + mirror * mirrorMod * 0.65) * ((specExp + 2.0) / 8.0) * pow(ndh, specExp) * max(0.0, rawNdl);
          for (var b: u32 = 0u; b < 16u; b++) {
            let k = bandOf(frame.kWater, b);
            let directSun = bandOf(frame.sunSurface, b) * exp(-k * pathSun) * caus * sunTrans;
            let eSurf = directSun * ndl;
            incident[b] = incident[b] + eSurf + directSun * backNdl;
            rad[b] = rad[b] + beta[b] * ((refl[b] * eSurf + transCol[b] * directSun * backNdl) / PI + directSun * specAmt * 0.12);
          }
        }
      }
      let skyVis = 0.25 + 0.75 * clamp(N.z * 0.6 + 0.4, 0.0, 1.0);
      let skyScale = 0.34 * skyVis * aoMod;
      for (var b: u32 = 0u; b < 16u; b++) {
        let k = bandOf(frame.kWater, b);
        let bw = bandOf(frame.bWater, b);
        let skyE = bandOf(frame.sunSurface, b) * exp(-k * depthM * 1.05) * (0.28 + 1.8 * bw / max(0.04, k)) * skyScale;
        incident[b] = incident[b] + skyE;
        if (bounce == 0u) {
          rad[b] = rad[b] + beta[b] * (refl[b] + transCol[b]) * 0.26 * skyE / PI;
        } else if (bounce == maxBounces) {
          rad[b] = rad[b] + beta[b] * (refl[b] + transCol[b]) * skyE * 0.74 / PI;
        }
      }
    }

    let camFwdL = normalize(frame.fwdTanY.xyz);
    for (var li: u32 = 0u; li < nLamps; li++) {
      let lpW = frame.lamps[li].posPower.xyz;
      let pw = frame.lamps[li].posPower.w;
      let toL = lpW - wp;
      let dL = length(toL);
      let lDir = toL / max(0.001, dL);
      let beam = smoothstep(-0.15, 0.45, dot(-lDir, camFwdL));
      let rawL = dot(N, lDir);
      let wrap = clamp(mfp * 140.0, 0.0, 0.25);
      let ndlFront = max(0.0, (rawL + wrap) / (1.0 + wrap));
      let ndlBack = select(0.0, max(0.0, -rawL), thin > 0.001);
      if (beam > 0.001 && (ndlFront > 0.001 || ndlBack > 0.001)) {
        let shOrig = wp + select(-wn, wn, rawL >= 0.0) * rayEps;
        let sh = traceScene(shOrig, lDir, dL - 0.015, true);
        if (sh.t >= dL - 0.02) {
          let smokeAtt = select(1.0, exp(-smokeTauSegment(shOrig, lDir, dL)), bounce <= 1u);
          let geom = pw * beam * smokeAtt / (2.0 * PI * (dL * dL + 0.08));
          let halfV = normalize(lDir + V);
          let specExp = mix(80.0, 6.0, rough * rough);
          let spec = (f0 + mirror * mirrorMod * 0.4) * pow(max(0.0, dot(N, halfV)), specExp) * 0.4 * max(0.0, rawL);
          for (var b: u32 = 0u; b < 16u; b++) {
            let k = bandOf(frame.kWater, b);
            let lSpec = bandOf(frame.lampSpec, b);
            let lFlux = lSpec * exp(-k * dL) * geom;
            let eFront = lFlux * ndlFront;
            let eBack = lFlux * ndlBack;
            incident[b] = incident[b] + eFront + eBack;
            rad[b] = rad[b] + beta[b] * ((refl[b] * eFront + transCol[b] * eBack) / PI + lFlux * spec);
          }
        }
      }
    }

    // source: Mazel 1997 Stokes-shifted coral fluorescence
    var excite: f32 = 0.0;
    for (var b: u32 = 0u; b < 16u; b++) {
      excite = excite + incident[b] * bandOf(mat.fluoEx, b);
    }
    if (excite > 1.0e-6) {
      let fAmt = min(excite * max(0.0, c2) / PI, select(60.0, 22.0, bounce > 0u));
      for (var b: u32 = 0u; b < 16u; b++) {
        let emB = bandOf(mat.fluoEm, b);
        if (emB > 0.0) {
          rad[b] = rad[b] + beta[b] * emB * fAmt;
        }
      }
    }

    if (bounce == maxBounces) {
      break;
    }

    // source: living-ground/draw/src/main.rs diffuse reflection + diffuse thin-sheet transmission importance sampling
    let uChoice = rand01(rng);
    let uH1 = select(rand01(rng), fract(rotA + f32(sampleIdx) * 0.75487766 + f32(bounce) * 0.31), bounce == 0u);
    let uH2 = select(rand01(rng), fract(rotB + f32(sampleIdx) * 0.56984029 + f32(bounce) * 0.67), bounce == 0u);
    let mProb = clamp(mirror * mirrorMod, 0.0, 0.85);
    let remProb = max(0.05, 1.0 - mProb);
    let tShare = select(0.0, transSum / max(1.0e-5, reflSum + transSum), thin > 0.001);
    let tProb = remProb * clamp(tShare, 0.0, 0.90);
    let dProb = max(0.05, remProb - tProb);
    if (uChoice < mProb) {
      let reflD = normalize((rd - 2.0 * dot(rd, N) * N) + cosineHemi(N, uH1, uH2) * (rough * 0.25));
      ro = wp + wn * rayEps;
      rd = reflD;
      for (var b: u32 = 0u; b < 16u; b++) {
        beta[b] = beta[b] * (0.45 + 0.55 * bandOf(mat.base, b));
      }
    } else if (uChoice < mProb + tProb) {
      ro = wp - wn * rayEps;
      rd = cosineHemi(-N, uH1, uH2);
      let invT = 1.0 / max(0.08, tProb);
      for (var b: u32 = 0u; b < 16u; b++) {
        beta[b] = beta[b] * min(0.98, transCol[b] * invT);
      }
    } else {
      var nextO = wp + wn * rayEps;
      if (mfp > 0.0005 && bounce == 0u) {
        let t1 = makeOrthoBasis(wn);
        let t2 = cross(wn, t1);
        let ang = TAU * rand01(rng);
        let stepM = min(mfp, 0.0012) * (0.25 + 0.5 * rand01(rng));
        nextO = nextO + (t1 * cos(ang) + t2 * sin(ang)) * stepM;
      }
      ro = nextO;
      rd = cosineHemi(N, uH1, uH2);
      let invD = 1.0 / max(0.08, dProb);
      let bounceScale = select(1.0, 0.78, bounce == 0u && dayScale > 0.001);
      for (var b: u32 = 0u; b < 16u; b++) {
        beta[b] = beta[b] * min(0.96, refl[b] * invD) * bounceScale;
      }
    }
  }

  if (isIr) {
    return vec3<f32>(irRad, irRad, irRad);
  }

  var rgb = vec3<f32>(0.0);
  for (var b: u32 = 0u; b < 16u; b++) {
    let val = max(0.0, rad[b]) * bandOf(frame.filterSpec, b);
    rgb.x = rgb.x + val * bandOf(frame.bandToR, b);
    rgb.y = rgb.y + val * bandOf(frame.bandToG, b);
    rgb.z = rgb.z + val * bandOf(frame.bandToB, b);
  }
  return max(rgb, vec3<f32>(0.0));
}

@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let width = frame.counts.x;
  let height = frame.counts.y;
  if (gid.x >= width || gid.y >= height) {
    return;
  }
  let eye = frame.eyeTanX.xyz;
  let tanHalfX = frame.eyeTanX.w;
  let fwd = frame.fwdTanY.xyz;
  let tanHalfY = frame.fwdTanY.w;
  let right = frame.rightWidth.xyz;
  let up = frame.upHeight.xyz;
  let spp = max(1u, frame.counts.z);
  let frameSeed = frame.counts.w;
  let lensM = frame.cameraLens.x;
  let focusM = max(0.1, frame.cameraLens.y);

  var rng: u32 = pcgHash((gid.y * width + gid.x) * 9781u + frameSeed * 6271u + 17u);
  let rotA = rand01(&rng);
  let rotB = rand01(&rng);
  var sumRgb = vec3<f32>(0.0);
  var minDepth: f32 = INF;

  let gridN = select(1u, select(2u, select(3u, 4u, spp >= 12u), spp >= 6u), spp >= 4u);

  for (var s: u32 = 0u; s < spp; s++) {
    let sx = f32(s % gridN);
    let sy = f32((s / gridN) % gridN);
    let jx = (sx + rand01(&rng)) / f32(gridN);
    let jy = (sy + rand01(&rng)) / f32(gridN);
    let nx = ((f32(gid.x) + jx) / f32(width) - 0.5) * 2.0 * tanHalfX;
    let ny = (0.5 - (f32(gid.y) + jy) / f32(height)) * 2.0 * tanHalfY;
    var rd = normalize(fwd + right * nx + up * ny);
    var ro = eye;
    if (lensM > 0.0001) {
      let focusPt = eye + rd * (focusM / max(0.1, dot(rd, fwd)));
      let lr = lensM * sqrt(rand01(&rng));
      let la = TAU * rand01(&rng);
      ro = eye + right * (lr * cos(la)) + up * (lr * sin(la));
      rd = normalize(focusPt - ro);
    }
    var hitD: f32 = INF;
    let sampleRgb = tracePath(ro, rd, s, rotA, rotB, &rng, &hitD);
    sumRgb = sumRgb + min(sampleRgb, vec3<f32>(40.0));
    minDepth = min(minDepth, hitD);
  }

  let meanRgb = sumRgb / f32(spp);
  let outIdx = (gid.y * width + gid.x) * 4u;
  outRgb[outIdx + 0u] = meanRgb.x;
  outRgb[outIdx + 1u] = meanRgb.y;
  outRgb[outIdx + 2u] = meanRgb.z;
  outRgb[outIdx + 3u] = minDepth;
}
