fn airFindBracket(arrOff: u32, count: u32, val: f32) -> vec2f {
  var lo = 0u;
  var hi = count;
  for (var it = 0u; it < 10u; it++) {
    if (lo >= hi) { break; }
    let mid = (lo + hi) >> 1u;
    if (airWord(arrOff + mid) <= val) {
      lo = mid + 1u;
    } else {
      hi = mid;
    }
  }
  let idx = clamp(i32(lo) - 1, 0, i32(count) - 2);
  let i = u32(idx);
  let a = airWord(arrOff + i);
  let b = airWord(arrOff + i + 1u);
  let frac = clamp((val - a) / max(b - a, 1e-30), 0.0, 1.0);
  return vec2f(f32(i), frac);
}

fn airSeenTable(eminOff: u32, tsunOff: u32, tz: u32, tm: u32, topM: f32, zM: f32, ms: f32) -> vec4f {
  let u = sqrt(clamp(zM / topM, 0.0, 1.0)) * f32(tz - 1u);
  let i = min(u32(u), tz - 2u);
  let f = u - f32(i);
  let e0 = mix(airWord(eminOff + i), airWord(eminOff + i + 1u), f);
  let e = asin(clamp(ms, -1.0, 1.0));
  if (e <= e0) {
    return vec4f(0.0);
  }
  let x = sqrt(min((e - e0) / (0.5 * AIR_PI - e0), 1.0)) * f32(tm - 1u);
  let j = min(u32(x), tm - 2u);
  let g = x - f32(j);
  let k0 = tsunOff + (i * tm + j) * 4u;
  let k1 = tsunOff + ((i + 1u) * tm + j) * 4u;
  let r0 = mix(airV4(k0), airV4(k0 + 4u), g);
  let r1 = mix(airV4(k1), airV4(k1 + 4u), g);
  return mix(r0, r1, f);
}

fn airSunAt(base: u32, p: vec3f, s: vec3f) -> vec4f {
  if (airHeadU32(base, AIR_H_HAS_SOLVED) == 0u) {
    return vec4f(1.0);
  }
  let r = airHead(base, AIR_H_RADIUS_KM);
  return airLit(base, max(airAlt(p, r), 0.0) * 1e3, dot(airUp(p, r), s));
}

fn airLit(base: u32, zM: f32, ms: f32) -> vec4f {
  let airOff = base + airHeadU32(base, AIR_H_OFF_AIR);
  let topM = airHead(base, AIR_H_TOP_KM) * 1e3;
  return airSeenTable(
    base + airU32(airOff + 2u),
    base + airU32(airOff + 3u),
    airHeadU32(base, AIR_H_TZ),
    airHeadU32(base, AIR_H_TM),
    topM,
    zM,
    ms
  );
}

// source: OURS, a lamp whose whole light is under a thousandth of the strongest that arrives here changes no grey level
const AIR_LAMP_SHARE: f32 = 1e-3;

fn airStrongest(base: u32, zM: f32, up: vec3f) -> f32 {
  let sunBase = base + airHeadU32(base, AIR_H_OFF_SUNS);
  let count = airHeadU32(base, AIR_H_SUN_COUNT);
  if (count < 2u) { return 0.0; }
  var most = 0.0;
  for (var i = 0u; i < count; i++) {
    let sun = sunBase + i * AIR_SUN_WORDS;
    let above = airV4(sun + 4u);
    // source: lamps.ts, the strongest lamp lies first. The air gives no lamp more than it sends, so none behind one that sends less than the strongest gives here is asked
    if (airBmax(above) <= most) { break; }
    most = max(most, airBmax(airLit(base, zM, dot(up, airV3(sun))) * above));
  }
  return most;
}

fn airLampCounts(fluxAbove: vec4f, most: f32) -> bool { return airBmax(fluxAbove) >= AIR_LAMP_SHARE * most; }

fn airSunBareAt(base: u32, p: vec3f, s: vec3f) -> vec4f {
  if (airHeadU32(base, AIR_H_HAS_BARE) == 0u) {
    return vec4f(1.0);
  }
  let airOff = base + airHeadU32(base, AIR_H_OFF_AIR);
  let r = airHead(base, AIR_H_RADIUS_KM);
  let topM = airHead(base, AIR_H_TOP_KM) * 1e3;
  let zM = max(airAlt(p, r), 0.0) * 1e3;
  let ms = dot(airUp(p, r), s);
  return airSeenTable(
    base + airU32(airOff + 4u),
    base + airU32(airOff + 5u),
    airHeadU32(base, AIR_H_TZ),
    airHeadU32(base, AIR_H_TM),
    topM,
    zM,
    ms
  );
}

fn airGroundSky(base: u32, ms: f32) -> vec4f {
  if (airHeadU32(base, AIR_H_HAS_SOLVED) == 0u) {
    return vec4f(0.0);
  }
  let airOff = base + airHeadU32(base, AIR_H_OFF_AIR);
  let axOff = base + airU32(airOff + 1u);
  let gdOff = base + airU32(airOff + 6u);
  let axLen = airHeadU32(base, AIR_H_AX_LEN);
  let br = airFindBracket(axOff, axLen, ms);
  let j = u32(br.x);
  return mix(airV4(gdOff + j * 4u), airV4(gdOff + (j + 1u) * 4u), br.y);
}

fn airNodeAt(base: u32, hKm: f32) -> AirNode {
  var node = AirNode(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
  let topKm = airHead(base, AIR_H_TOP_KM);
  if (hKm > topKm || airHeadU32(base, AIR_H_HAS_SOLVED) == 0u) {
    return node;
  }
  let airOff = base + airHeadU32(base, AIR_H_OFF_AIR);
  let nodesOff = base + airU32(airOff + 14u);
  let scatCount = airHeadU32(base, AIR_H_SCAT_COUNT);
  let u = sqrt(min(max(hKm, 0.0) / topKm, 1.0)) * f32(AIR_NN - 1u);
  let i = min(u32(u), AIR_NN - 2u);
  let f = u - f32(i);
  node.ext = mix(airV4(nodesOff + i * 4u), airV4(nodesOff + (i + 1u) * 4u), f);
  let scaOff = nodesOff + AIR_NN * 5u;
  if (scatCount > 0u) {
    node.sca0 = mix(airV4(scaOff + (i * scatCount) * 4u), airV4(scaOff + ((i + 1u) * scatCount) * 4u), f);
  }
  if (scatCount > 1u) {
    node.sca1 = mix(airV4(scaOff + (i * scatCount + 1u) * 4u), airV4(scaOff + ((i + 1u) * scatCount + 1u) * 4u), f);
  }
  if (scatCount > 2u) {
    node.sca2 = mix(airV4(scaOff + (i * scatCount + 2u) * 4u), airV4(scaOff + ((i + 1u) * scatCount + 2u) * 4u), f);
  }
  if (scatCount > 3u) {
    node.sca3 = mix(airV4(scaOff + (i * scatCount + 3u) * 4u), airV4(scaOff + ((i + 1u) * scatCount + 3u) * 4u), f);
  }
  if (scatCount > 4u) {
    node.sca4 = mix(airV4(scaOff + (i * scatCount + 4u) * 4u), airV4(scaOff + ((i + 1u) * scatCount + 4u) * 4u), f);
  }
  if (scatCount > 5u) {
    node.sca5 = mix(airV4(scaOff + (i * scatCount + 5u) * 4u), airV4(scaOff + ((i + 1u) * scatCount + 5u) * 4u), f);
  }
  return node;
}

fn airNodeSca(node: AirNode, c: u32) -> vec4f {
  if (c == 0u) { return node.sca0; }
  if (c == 1u) { return node.sca1; }
  if (c == 2u) { return node.sca2; }
  if (c == 3u) { return node.sca3; }
  if (c == 4u) { return node.sca4; }
  return node.sca5;
}

// Where the tables of an air by height lie, the same for a whole ray
struct AirHeights {
  topKm: f32,
  solved: bool,
  count: u32,
  scatterers: u32,
  ext: u32,
  much: u32,
  scale: u32,
}

fn airHeights(base: u32) -> AirHeights {
  let air = base + airHeadU32(base, AIR_H_OFF_AIR);
  return AirHeights(airHead(base, AIR_H_TOP_KM), airHeadU32(base, AIR_H_HAS_SOLVED) != 0u, airHeadU32(base, AIR_H_NZ), airHeadU32(base, AIR_H_SCAT_COUNT),
    base + airU32(air + 9u), base + airU32(air + 11u), base + airU32(air + 14u) + AIR_NN * 4u);
}

fn airScaleKm(at: AirHeights, hKm: f32) -> f32 {
  if (!at.solved || at.topKm <= 0.0) { return 1.0; }
  let u = sqrt(min(max(hKm, 0.0) / at.topKm, 1.0)) * f32(AIR_NN - 1u);
  return airWord(at.scale + min(u32(u), AIR_NN - 2u));
}

// source: f32, a tenth of a metre in the 50 m between the lowest two heights
const AIR_OWN_HEIGHT: f32 = 2e-3;
struct SkyHarmonics {
  offsets: vec4u,
  weights: vec4f,
}

fn airHarmonics(base: u32, zM: f32, ms: f32) -> SkyHarmonics {
  let airOff = base + airHeadU32(base, AIR_H_OFF_AIR);
  let nc = airHeadU32(base, AIR_H_NC);
  let znLen = airHeadU32(base, AIR_H_ZN_LEN);
  let axLen = airHeadU32(base, AIR_H_AX_LEN);
  let brZ = airFindBracket(base + airU32(airOff + 0u), znLen, zM);
  let brM = airFindBracket(base + airU32(airOff + 1u), axLen, ms);
  // A place at a height of the table's own is read there alone
  let near = round(brZ.y);
  let own = abs(brZ.y - near) < AIR_OWN_HEIGHT;
  let iz = u32(brZ.x) + select(0u, u32(near), own);
  let fz = select(brZ.y, 0.0, own);
  let jm = u32(brM.x);
  let gm = brM.y;

  let harmOff = base + airU32(airOff + 7u);
  let base00 = harmOff + ((iz * axLen + jm) * nc) * 4u;
  let base01 = harmOff + ((iz * axLen + jm + 1u) * nc) * 4u;
  let base10 = harmOff + (((iz + 1u) * axLen + jm) * nc) * 4u;
  let base11 = harmOff + (((iz + 1u) * axLen + jm + 1u) * nc) * 4u;
  let wp = (1.0 - fz) * (1.0 - gm);
  let wq = (1.0 - fz) * gm;
  let wr = fz * (1.0 - gm);
  let ws = fz * gm;

  return SkyHarmonics(vec4u(base00, base01, base10, base11), vec4f(wp, wq, wr, ws));
}

fn airHarmonic(grid: SkyHarmonics, index: u32) -> vec4f {
  let o = grid.offsets + vec4u(index * 4u);
  let w = grid.weights;
  var moment = w.x * airV4(o.x) + w.y * airV4(o.y);
  if (w.z + w.w > 0.0) { moment += w.z * airV4(o.z) + w.w * airV4(o.w); }
  return moment;
}

// The light that has been scattered before, in moments about the upright and the star, as a ray meets it
fn airLater(base: u32, zM: f32, up: f32, ms: f32, cosp: f32) -> array<vec4f, 6> {
  let airOff = base + airHeadU32(base, AIR_H_OFF_AIR);
  let order = airHeadU32(base, AIR_H_ORDER);

  let grid = airHarmonics(base, zM, ms);
  var per: array<vec4f, 6>;
  for (var l = 0u; l < 6u; l++) {
    per[l] = vec4f(0.0);
  }
  let s = sqrt(max(0.0, 1.0 - up * up));
  var c0 = 1.0;
  var c1 = cosp;
  var pmm = 1.0;
  var k = 0u;
  for (var q0 = 0u; q0 <= order; q0++) {
    var cq = 1.0;
    if (q0 > 0u) {
      pmm *= s * sqrt(f32(2u * q0 - 1u) / f32(2u * q0));
      if (q0 == 1u) {
        cq = c1;
      } else {
        let ct = 2.0 * cosp * c1 - c0;
        c0 = c1;
        c1 = ct;
        cq = c1;
      }
    }
    let w = select(1.41421356, 1.0, q0 == 0u) * cq;
    var p0 = 0.0;
    var p1 = pmm;
    for (var l = q0; l <= order; l++) {
      let bw = p1 * w;
      let hv = airHarmonic(grid, k);
      per[l] += bw * hv;
      k += 1u;
      let lf = f32(l);
      let qf = f32(q0);
      let den = sqrt((lf + 1.0) * (lf + 1.0) - qf * qf);
      let pt = ((2.0 * lf + 1.0) * up * p1 - sqrt(max(0.0, lf * lf - qf * qf)) * p0) / den;
      p0 = p1;
      p1 = pt;
    }
  }
  return per;
}

struct AirMix {
  ext: vec4f,
  // How much of each scatterer stands in a cubic metre, beside where it is thickest
  much: array<f32, 6>,
}

fn airMixAt(at: AirHeights, hKm: f32) -> AirMix {
  var air: AirMix;
  let u = sqrt(min(max(hKm, 0.0) / at.topKm, 1.0)) * f32(at.count - 1u);
  let i = min(u32(u), at.count - 2u);
  let f = u - f32(i);
  air.ext = mix(airV4(at.ext + i * 4u), airV4(at.ext + (i + 1u) * 4u), f) * 1e3;
  for (var c = 0u; c < at.scatterers; c++) {
    air.much[c] = mix(airWord(at.much + i * at.scatterers + c), airWord(at.much + (i + 1u) * at.scatterers + c), f);
  }
  return air;
}

// How thick the air is to the eye, in the band where it is thickest
fn airThickAt(at: AirHeights, hKm: f32) -> f32 {
  let u = sqrt(min(max(hKm, 0.0) / at.topKm, 1.0)) * f32(at.count - 1u);
  let i = min(u32(u), at.count - 2u);
  return airBmax(mix(airV4(at.ext + i * 4u), airV4(at.ext + (i + 1u) * 4u), u - f32(i))) * 1e3;
}

// How far a ray goes from a height to that height of the table which lies nearest to another, or nought where it does not come there
fn airToOwnHeight(base: u32, fromKm: f32, up: f32, towardKm: f32, radiusKm: f32) -> f32 {
  let heights = base + airU32(base + airHeadU32(base, AIR_H_OFF_AIR));
  let at = airFindBracket(heights, airHeadU32(base, AIR_H_ZN_LEN), towardKm * 1e3);
  let climb = airWord(heights + u32(at.x) + u32(round(at.y))) * 1e-3 - fromKm;
  let half = up * (radiusKm + fromKm);
  let rest = climb * (2.0 * (radiusKm + fromKm) + climb);
  let root = half * half + rest;
  if (root <= 0.0 || climb * up <= 0.0) { return 0.0; }
  return rest / (half + sign(half) * sqrt(root));
}

fn airPhaseAtOff(pOff: u32, c: f32) -> vec4f {
  let x = sqrt(acos(clamp(c, -1.0, 1.0)) / AIR_PI) * f32(AIR_NT - 1u);
  let i = min(u32(x), AIR_NT - 2u);
  let f = x - f32(i);
  return mix(airV4(pOff + i * 4u), airV4(pOff + (i + 1u) * 4u), f);
}

fn airBentDepth(k: u32) -> f32 {
  let x = f32(k) / f32(AIR_NB - 1u);
  return 0.05 * (exp2(x * 8.0) - 1.0) * 6.0;
}

fn airBentRow(t: f32) -> f32 {
  return log_one_plus(max(t, 0.0) / 0.3) / (8.0 * 0.6931471806) * f32(AIR_NB - 1u);
}

fn airPhaseSeen(base: u32, idx: u32, c: f32, t: f32, less: bool) -> vec4f {
  let descOff = base + airHeadU32(base, AIR_H_OFF_PHASES) + idx * AIR_PHASE_WORDS;
  let fVec = airV4(descOff + 4u);
  let pOff = base + airU32(descOff + 12u);
  let bOffRel = airU32(descOff + select(13u, 14u, less));
  if (bOffRel == 0u) {
    return airPhaseAtOff(pOff, c) * airEx(-t * (1.0 - fVec.y));
  }
  let tabOff = base + bOffRel;
  let x = sqrt(acos(clamp(c, -1.0, 1.0)) / AIR_PI) * f32(AIR_NA - 1u);
  let i = min(u32(x), AIR_NA - 2u);
  let f = x - f32(i);
  let y = airBentRow(t);
  if (y >= f32(AIR_NB - 1u)) {
    let k = (AIR_NB - 1u) * AIR_NA + i;
    let v = mix(airV4(tabOff + k * 4u), airV4(tabOff + (k + 1u) * 4u), f) * airEx(-(t - airBentDepth(AIR_NB - 1u)) * (1.0 - fVec.y));
    return select(max(v, vec4f(0.0)), v, less);
  }
  let k = min(u32(y), AIR_NB - 2u);
  let g = y - f32(k);
  let o0 = (k * AIR_NA + i) * 4u;
  let o1 = ((k + 1u) * AIR_NA + i) * 4u;
  let sm = mix(
    mix(airV4(tabOff + o0), airV4(tabOff + o0 + 4u), f),
    mix(airV4(tabOff + o1), airV4(tabOff + o1 + 4u), f),
    g
  );
  let p = airPhaseAtOff(pOff, c);
  let t0 = airBentDepth(k);
  let t1 = airBentDepth(k + 1u);
  let own0 = airEx(-t0) * (vec4f(1.0) - select(vec4f(0.0), fVec * t0, less));
  let own1 = airEx(-t1) * (vec4f(1.0) - select(vec4f(0.0), fVec * t1, less));
  let own = mix(own0, own1, g);
  let v = sm + own * p;
  return select(max(v, vec4f(0.0)), v, less);
}

fn airHazeSeen(tabOff: u32, c: f32, td: vec4f) -> vec4f {
  let x = sqrt(acos(clamp(c, -1.0, 1.0)) / AIR_PI) * f32(AIR_NA - 1u);
  let i = min(u32(x), AIR_NA - 2u);
  let f = x - f32(i);
  var res = vec4f(0.0);
  for (var b = 0u; b < 4u; b++) {
    let y = min(airBentRow(airBand(td, b)), f32(AIR_NB - 1u));
    let k = min(u32(y), AIR_NB - 2u);
    let g = y - f32(k);
    let o0 = tabOff + (k * AIR_NA + i) * 4u + b;
    let o1 = tabOff + ((k + 1u) * AIR_NA + i) * 4u + b;
    let a = mix(airWord(o0), airWord(o0 + 4u), f);
    let e = mix(airWord(o1), airWord(o1 + 4u), f);
    let v = mix(a, e, g);
    if (b == 0u) { res.x = v; }
    else if (b == 1u) { res.y = v; }
    else if (b == 2u) { res.z = v; }
    else { res.w = v; }
  }
  return res;
}

fn airPlateAt(plateOff: u32, d: vec3f, sunD: vec3f) -> vec4f {
  let el = asin(clamp(d.z, -1.0, 1.0));
  var da = abs(atan2(d.y, d.x) - atan2(sunD.y, sunD.x));
  if (da > AIR_PI) {
    da = AIR_TAU - da;
  }
  let u = clamp((el + 0.5 * AIR_PI) / AIR_PI, 0.0, 1.0) * f32(AIR_PLATE_N - 1u);
  let v = clamp(da / AIR_PI, 0.0, 1.0) * f32(AIR_PLATE_N - 1u);
  let i = min(u32(u), AIR_PLATE_N - 2u);
  let j = min(u32(v), AIR_PLATE_N - 2u);
  let fu = u - f32(i);
  let fv = v - f32(j);
  let r0 = plateOff + (i * AIR_PLATE_N + j) * 4u;
  let r1 = plateOff + ((i + 1u) * AIR_PLATE_N + j) * 4u;
  return mix(
    mix(airV4(r0), airV4(r0 + 4u), fv),
    mix(airV4(r1), airV4(r1 + 4u), fv),
    fu
  );
}
