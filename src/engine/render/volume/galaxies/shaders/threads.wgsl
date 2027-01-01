// source: Groeneboom & Dahle 2014 GAMER octave rotations and lacunarities (makers/cosmos/galaxy/physics/dust/gamer/index.ts).
const GAL_GAMER_ROT = array<mat3x3f, 16>(
  mat3x3f(-0.473264061, -0.593883593, 0.650633081, 0.819166414, -0.568353948, 0.077072532, 0.324017768, 0.569452428, 0.755470991),
  mat3x3f(0.022056906, -0.419102993, 0.907670741, -0.487977197, 0.787885593, 0.375652164, -0.872577646, -0.451208348, -0.187134385),
  mat3x3f(-0.779260988, -0.108879124, 0.617169060, 0.297452481, 0.802540428, 0.517156536, -0.551610673, 0.586578382, -0.593002081),
  mat3x3f(-0.307230408, 0.596488417, -0.741492445, -0.875453971, -0.482627768, -0.025510432, -0.373081521, 0.641304924, 0.670476079),
  mat3x3f(0.411442194, -0.731828707, -0.543269790, 0.369166680, -0.411166757, 0.833461373, -0.833325437, -0.543478281, 0.100995421),
  mat3x3f(0.025535030, 0.972743117, -0.230475139, -0.522413285, 0.209549134, 0.826543115, 0.852309992, 0.099297471, 0.513524771),
  mat3x3f(0.776746801, 0.463689631, -0.426211607, 0.411153761, 0.139304724, 0.900858912, 0.477092226, -0.874977783, -0.082443237),
  mat3x3f(0.083872324, -0.993188475, -0.080883170, -0.981604124, -0.068376628, -0.178263795, 0.171519029, 0.094346652, -0.980652809),
  mat3x3f(-0.409335596, 0.658521157, -0.631501588, 0.081703951, -0.662907009, -0.744230315, -0.908718237, -0.356236134, 0.217547655),
  mat3x3f(0.962796727, -0.220976730, 0.155536966, 0.084076046, 0.791972767, 0.604739907, -0.256814489, -0.569164670, 0.781087637),
  mat3x3f(0.703497007, 0.268356121, -0.658085826, 0.210131203, 0.806030654, 0.553316783, 0.678923294, -0.527541066, 0.510650158),
  mat3x3f(-0.878406456, 0.295964566, 0.375242685, -0.477113515, -0.588505584, -0.652705042, 0.027654851, -0.752373679, 0.658155799),
  mat3x3f(0.011626837, 0.724139579, 0.689555427, 0.766973902, -0.448918296, 0.458501250, 0.641572950, 0.523540097, -0.560615659),
  mat3x3f(0.487021719, -0.839496512, -0.240946989, -0.753694712, -0.264572045, -0.601619410, 0.441309558, 0.474602190, -0.761576414),
  mat3x3f(-0.778879093, 0.524018100, 0.344604684, -0.092244165, 0.447765918, -0.889379951, -0.620353425, -0.724507221, -0.300417900),
  mat3x3f(-0.725021922, 0.661224919, 0.192678020, 0.616489190, 0.498338049, 0.609590245, 0.307057472, 0.560750208, -0.768944025),
);
const GAL_GAMER_LAC = array<f32, 16>(1.026422876, 0.975344016, 1.029972231, 0.971604736, 1.020229898, 1.009608518, 0.995778871, 0.972968732, 1.032569132, 0.973499101, 0.978477624, 0.997207780, 1.031029978, 0.977860153, 1.029337512, 1.002961750);

fn galOctaveOffset(k: f32) -> vec3f {
  return fract(vec3f(0.6180339, 0.7548777, 0.5698403) * (k + 1.0));
}

fn galGamerProject4(h: vec4u, dx: vec4f, dy: vec4f, dz: vec4f) -> vec4f {
  let r = (h >> vec4u(2u)) * 0x55555556u;
  let a = select(dx, dy, r >= vec4u(0x80000000u));
  let b = select(dz, dy, r < vec4u(0x40000000u));
  return select(a, -a, (h & vec4u(1u)) != vec4u(0u)) + select(b, -b, (h & vec4u(2u)) != vec4u(0u));
}

// source: good-march dust-field.wgsl vectorised triple32 lattice gradient noise.
fn galGamerNoise(p: vec3f) -> f32 {
  let cell = floor(p);
  let ic = vec3u(vec3i(cell));
  let f = p - cell;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  const PX: u32 = 0x8da6b343u;
  const PY: u32 = 0xd8163841u;
  const PZ: u32 = 0xcb1ab31fu;
  let base = ic.x * PX + ic.y * PY + ic.z * PZ;
  var lo = base + vec4u(0u, PX, PY, PX + PY);
  var hi = lo + vec4u(PZ);
  lo = (lo ^ (lo >> vec4u(16u))) * 0x7feb352du;
  hi = (hi ^ (hi >> vec4u(16u))) * 0x7feb352du;
  lo = (lo ^ (lo >> vec4u(15u))) * 0x846ca68bu;
  hi = (hi ^ (hi >> vec4u(15u))) * 0x846ca68bu;
  lo = lo ^ (lo >> vec4u(16u));
  hi = hi ^ (hi >> vec4u(16u));
  let dx = vec4f(f.x, f.x - 1.0, f.x, f.x - 1.0);
  let dy = vec4f(f.y, f.y, f.y - 1.0, f.y - 1.0);
  let p0 = galGamerProject4(lo, dx, dy, vec4f(f.z));
  let p1 = galGamerProject4(hi, dx, dy, vec4f(f.z - 1.0));
  let z = mix(p0, p1, u.z);
  let y = mix(z.xy, z.zw, u.y);
  return mix(y.x, y.y, u.x);
}

fn galShear(base: u32, r: f32) -> vec2f {
  let sol2 = galHead(base, GALAXY_HEAD_SOLAR2);
  let maxR = max(sol2.w, 1e-6);
  let u = clamp(15.0 * sqrt(max(r, 0.0) / maxR), 0.0, 15.0);
  let i = min(u32(u), 14u);
  let j = i + 1u;
  let a = galHead(base, GALAXY_HEAD_SHEAR_TURN + (i >> 2u))[i & 3u];
  let b = galHead(base, GALAXY_HEAD_SHEAR_TURN + (j >> 2u))[j & 3u];
  return vec2f(sol2.z * mix(a, b, u - f32(i)), 0.5 * u * abs(b - a));
}

fn galGamerResolve(width: f32) -> f32 {
  return 1.0 - smoothstep(0.25, 0.5, width);
}

fn galGamerLutRead(lutStart: u32, band: u32, zr: f32, su: f32) -> f32 {
  let u = sqrt(min(abs(zr), 8.0) / 8.0);
  let x = clamp(u * 64.0 - 0.5, 0.0, 63.0);
  let y = clamp(su, 0.0, 1.0) * 63.0;
  let ix = min(u32(floor(x)), 62u);
  let iy = min(u32(floor(y)), 62u);
  let fx = x - f32(ix);
  let fy = y - f32(iy);
  let sliceOff = band * 64u * 64u;
  let v00 = galLutScalar(lutStart, sliceOff + iy * 64u + ix);
  let v10 = galLutScalar(lutStart, sliceOff + iy * 64u + ix + 1u);
  let v01 = galLutScalar(lutStart, sliceOff + (iy + 1u) * 64u + ix);
  let v11 = galLutScalar(lutStart, sliceOff + (iy + 1u) * 64u + ix + 1u);
  return mix(mix(v00, v10, fx), mix(v01, v11, fx), fy);
}

var<private> gal_noise_reads: u32;

struct GalThreads {
  fine: f32,
  coarse: f32,
  first: f32,
}

// source: makers/cosmos/galaxy/physics/dust/gamer/index.ts, from cloud/galaxy-real 129a8dc23: the finer bands run along the coarser strands, and each eddy has the shear of its own turnover.
const GAL_LANE_WARP: f32 = 0.03;
const GAL_LANE_SQUEEZE: f32 = 1.2;

struct GalOctaveFrame {
  at: vec3f,
  stretch: f32,
}

fn galEddyAge(freq: f32) -> f32 { return pow(max(freq, 1.0), -0.666666667); }
fn galStretch(strain: f32) -> f32 { return 0.5 * (abs(strain) + sqrt(4.0 + strain * strain)); }

fn galTurned(p: vec3f, angle: f32) -> vec3f {
  let c = cos(angle);
  let s = sin(angle);
  return vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
}

fn galUnseen(unresolved: vec2f, driven: vec2f) -> f32 {
  return min(1.0, sqrt(dot(unresolved, 1.0 / max(driven, vec2f(1e-20))) / select(1.0, 2.0, driven.y > 0.0)));
}

// source: makers/cosmos/galaxy/physics/dust/gamer/index.ts gamerDrive, no eddy is larger than its layer.
fn galGamerDrive(r: f32, reach: vec2f, freq: f32) -> f32 {
  if (r >= reach.x) { return 1.0; }
  return 1.0 - smoothstep(0.0, 1.0, 1.0 / (max(reach.y + (1.0 - reach.y) * r / reach.x, 0.25) * freq) - 1.0);
}

fn galOwnSide(base: u32, p: vec3f) -> vec3f { return vec3f(p.x, galHead(base, GALAXY_HEAD_GAMER_PHASE).w * p.y, p.z); }

fn galThreads(base: u32, world: vec3f, footFine: f32, footCoarse: f32) -> GalThreads {
  let lutStart = base + galHeadU(base, GALAXY_HEAD_PARTS).x;
  let shape = galHead(base, GALAXY_HEAD_GAMER_SHAPE);
  if (shape.x <= 0.0) {
    return GalThreads(1.0, 1.0, 1.0);
  }
  let gScale = galHead(base, GALAXY_HEAD_GAMER_SCALE);
  let phased = galHead(base, GALAXY_HEAD_GAMER_PHASE);
  let phase = phased.xyz;
  let gamerMeta = galHead(base, GALAXY_HEAD_GAMER_META);
  let r = length(world.xy);
  let sh = galShear(base, r) * gScale.z * vec2f(phased.w, 1.0);
  let sheets = u32(gamerMeta.w);
  let lanes = sheets > 0u;
  let top = max(gScale.x, 1e-6);
  let own = vec3f(world.x, phased.w * world.y, world.z * gScale.w) / top;
  let whole = GalOctaveFrame(galTurned(own, sh.x), max(galStretch(sh.y), gScale.w));
  let fpF = max(footFine, 0.0) / top;
  let fpC = max(footCoarse, max(footFine, 0.0)) / top;
  let wantCoarse = footCoarse > footFine;

  var phiF = 1.0;
  var phiC = 1.0;
  var phiFirst = 1.0;
  var f0 = 1.0;
  var moved = vec3f(0.0);

  for (var b = 0u; b < 4u; b++) {
    let ampRow = galHead(base, GALAXY_HEAD_GAMER_AMP + b);
    let squeeze = select(1.0, GAL_LANE_SQUEEZE, lanes && b > 0u);
    var sumF = vec2f(0.0);
    var sumC = vec2f(0.0);
    var unF = vec2f(0.0);
    var unC = vec2f(0.0);
    var driven = vec2f(0.0);
    var freq = f0;
    var hasF = false;
    var hasC = false;
    let least = select(whole.stretch, max(galStretch(sh.y * galEddyAge(f0)), gScale.w), lanes) * squeeze;
    if (gScale.y >= 1.04 && fpF * least * f0 >= 0.5) {
      for (var j = 0u; j < 4u; j++) {
        freq *= gScale.y * GAL_GAMER_LAC[4u * b + j];
      }
      f0 = freq;
      continue;
    }
    for (var j = 0u; j < 4u; j++) {
      let k = 4u * b + j;
      let ak = ampRow[j] * select(1.0, galGamerDrive(r, shape.zw, freq), b == 0u);
      let sum = select(vec2f(1.0, 0.0), vec2f(0.0, 1.0), lanes && b >= sheets && (j == 1u || j == 2u));
      var frame = whole;
      if (lanes) {
        let age = galEddyAge(freq);
        frame = GalOctaveFrame(galTurned(own, sh.x * age) + moved, max(galStretch(sh.y * age), gScale.w) * squeeze);
      }
      driven += sum * (ak * ak);
      let wF = galGamerResolve(fpF * frame.stretch * freq);
      let wC = select(wF, galGamerResolve(fpC * frame.stretch * freq), wantCoarse);
      unF += sum * ((1.0 - wF * wF) * ak * ak);
      unC += sum * ((1.0 - wC * wC) * ak * ak);
      if (wF > 0.0) {
        hasF = true;
        hasC = hasC || (wC > 0.0);
        gal_noise_reads += 1u;
        let n = ak * galGamerNoise(GAL_GAMER_ROT[k] * (frame.at * freq) + 17.0 * galOctaveOffset(f32(k)) + 31.0 * phase);
        sumF += sum * (wF * n);
        if (wantCoarse && wC > 0.0) { sumC += sum * (wC * n); }
      }
      freq *= gScale.y * GAL_GAMER_LAC[k];
    }
    if (hasF) {
      let unit = 1.0 / (sqrt(max(driven, vec2f(1e-20))) * gamerMeta.y);
      let z = sumF * unit;
      let bandPhiF = exp(galGamerLutRead(lutStart, b, length(z), galUnseen(unF, driven)));
      phiF *= bandPhiF;
      if (b == 0u) { phiFirst = bandPhiF; }
      if (wantCoarse && hasC) {
        phiC *= exp(galGamerLutRead(lutStart, b, length(sumC * unit), galUnseen(unC, driven)));
      }
      if (lanes) { moved += (z.x * vec3f(0.36, 0.48, 0.8) + z.y * vec3f(0.8, -0.6, 0.0)) * (GAL_LANE_WARP / f0); }
    }
    f0 = freq;
  }

  return GalThreads(phiF, select(phiF, phiC, wantCoarse), phiFirst);
}

// source: cloud/pillars tools/nebular/craft/march.ts sc.field, the galaxy's own gas at a place in one of its nebulae, as fine as a ray sees it and as wide as a patch of the nebula's map
var<private> neb_galaxy: u32;
fn neb_gas(p: vec3f, fine: f32, wide: f32) -> vec2f {
  let threads = galThreads(neb_galaxy, p, fine, wide);
  return max(vec2f(threads.fine, threads.coarse), vec2f(1e-4));
}
