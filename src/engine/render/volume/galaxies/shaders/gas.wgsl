fn galGasRow(base: u32, u: f32, k: u32) -> vec4f {
  let x = clamp(u * 64.0 - 0.5, 0.0, 63.0);
  let i = min(u32(floor(x)), 62u);
  return mix(
    galHead(base, GALAXY_HEAD_GAS_ROWS + 2u * i + k),
    galHead(base, GALAXY_HEAD_GAS_ROWS + 2u * (i + 1u) + k),
    x - f32(i),
  );
}
struct GalCavity {
  factor: f32,
  blend: f32,
  wall: f32,
}

fn galCavity(base: u32, p: vec3f) -> GalCavity {
  let b1 = galHead(base, GALAXY_HEAD_BUBBLE1);
  if (b1.w <= 0.0) { return GalCavity(1.0, 0.0, 1e20); }
  let b0 = galHead(base, GALAXY_HEAD_BUBBLE0);
  let d = p - b0.xyz;
  let rad = max(b0.w, 1e-5);
  let hz = max(select(b1.y, b1.x, d.z > 0.0), 1e-5);
  let rr = length(vec2f(length(d.xy) / rad, d.z / hz));
  var f = 1.0;
  if (rr <= 1e-6) {
    f = 0.0;
  } else if (b1.z > 0.0) {
    let off = length(d) * (1.0 - 1.0 / rr);
    let hw = 0.5 * b1.z;
    f = smoothstep(-hw, hw, off);
  } else {
    f = smoothstep(0.8, 1.2, rr);
  }
  let blend = 1.0 - smoothstep(rad, 2.0 * rad, length(d.xy));
  let wall = select(1e20, galHead(base, GALAXY_HEAD_SOLAR2).x, blend > 0.0);
  return GalCavity(f, blend, wall);
}

struct GalHeights {
  h: vec4f,
  dig: f32,
}

fn galHeights(base: u32, pl: vec3f) -> GalHeights {
  let gasGeom = galHead(base, GALAXY_HEAD_GAS_GEOM);
  let gasMisc = galHead(base, GALAXY_HEAD_GAS_MISC);
  let r = max(length(pl.xy), 1e-9);
  let u = log(r / max(gasGeom.x, 1e-9)) / max(gasGeom.y, 1e-5);
  let row0 = galGasRow(base, u, 0u);
  return GalHeights(vec4f(max(row0.xyz, vec3f(1e-9)), max(gasMisc.x, 1e-6)), max(gasMisc.y, 1e-6));
}

fn galSolarLayerAt(base: u32, cav: GalCavity, z: f32, hw: f32) -> vec4f {
  let sol0 = galHead(base, GALAXY_HEAD_SOLAR0);
  let sol1 = galHead(base, GALAXY_HEAD_SOLAR1);
  let ds = z - sol1.x;
  let h = max(sol1.yzw, vec3f(1e-6));
  return cav.blend * sol0 * vec4f(galSech2(ds, h.x), galSech2(ds, h.y), galSech2(ds, h.z), galExpP(ds, max(hw, 1e-6)));
}

fn galSolarLayerColumn(base: u32, cav: GalCavity, za: f32, zb: f32, stepLen: f32, hw: f32) -> vec4f {
  let sol0 = galHead(base, GALAXY_HEAD_SOLAR0);
  let sol1 = galHead(base, GALAXY_HEAD_SOLAR1);
  let da = za - sol1.x;
  let db = zb - sol1.x;
  let dd = db - da;
  let h = max(sol1.yzw, vec3f(1e-6));
  let hLift = max(hw, 1e-6);
  if (abs(dd) > 0.05 * min(h.x, min(h.y, min(h.z, hLift)))) {
    let f = vec4f(
      galSech2CdfDiff(da, db, h.x),
      galSech2CdfDiff(da, db, h.y),
      galSech2CdfDiff(da, db, h.z),
      galExpCdfDiff(da, db, hLift),
    ) * (stepLen / dd);
    return cav.blend * sol0 * f;
  }
  let zm = 0.5 * (za + zb);
  return (galSolarLayerAt(base, cav, za, hLift) + 4.0 * galSolarLayerAt(base, cav, zm, hLift) + galSolarLayerAt(base, cav, zb, hLift)) * (stepLen / 6.0);
}
struct GalPlace {
  uv: vec2f,
  lod: f32,
  edge: f32,
}

fn galPlace(base: u32, xy: vec2f, foot: f32) -> GalPlace {
  let geom = galHead(base, GALAXY_HEAD_GAS_GEOM);
  let r = max(length(xy), 1e-9);
  let u = log(r / geom.x) / geom.y;
  let turns = (atan2(xy.y, xy.x) - galGasRow(base, u, 0u).w) / GAL_TWO_PI;
  let texel = r * max(geom.y / geom.z, GAL_TWO_PI / geom.w);
  return GalPlace(vec2f(turns - floor(turns), u), log2(max(foot, 1e-30) / texel), clamp((1.0 - u) * geom.z, 0.0, 1.0));
}

fn galGasMap(base: u32, map: u32, at: GalPlace) -> vec4f {
  return galSampleMip(base + map, u32(galHead(base, GALAXY_HEAD_GAS_GEOM).w), galHeadU(base, GALAXY_HEAD_MAP_SIZES).x, at.uv, at.lod, true);
}

// source: good-march vt-sample.wgsl vt_sheet_d signed distance to the middle of the gas sheet.
fn galSheetD(base: u32, p: vec3f, foot: f32) -> f32 {
  return p.z - galGasMap(base, galHeadU(base, GALAXY_HEAD_MAPS).y, galPlace(base, p.xy, foot)).x;
}

struct GalColumn {
  dust: f32,
  plain: f32,
  hii: f32,
  dig: f32,
  at: f32,
  leastH: f32,
  strand: f32,
  deep: f32,
}

fn galStepShare(da: f32, db: f32, h: f32, whole: f32, atA: f32, atMid: f32, atB: f32, stepLen: f32) -> f32 {
  let dd = db - da;
  if (abs(dd) > 0.05 * h) { return whole * stepLen / dd; }
  return (atA + 4.0 * atMid + atB) * (stepLen / 6.0);
}

// source: good-march vt-sample.wgsl vt_sheet_at, vt_disc_column and vt_sheet_column: the profile over a step is exact, the maps are read where it is thickest.
fn galGasColumn(base: u32, pa: vec3f, pb: vec3f, da: f32, db: f32, stepLen: f32, foot: f32, jitter: f32, keeps: f32) -> GalColumn {
  let misc = galHead(base, GALAXY_HEAD_GAS_MISC);
  let maps = galHeadU(base, GALAXY_HEAD_MAPS);
  let dd = db - da;
  let wide = misc.x;
  let near = clamp(0.5 - 0.5 * (da + db) * dd / (dd * dd + wide * wide), 0.0, 1.0);
  let heights = galHeights(base, mix(pa, pb, near));
  let h = heights.h;
  let rate = 1.813799364 / h.z;
  let frac = galProfileAt(da * rate, db * rate, jitter);
  var column = GalColumn(0.0, 0.0, 0.0, 0.0, frac, min(h.x, min(h.y, h.z)), 1.0, 0.0);
  let nearest = select(0.0, min(abs(da), abs(db)), da * db > 0.0);
  if (nearest > 10.0 * h.z + 5.0 * h.w) { return column; }
  let p = mix(pa, pb, frac);
  let place = galPlace(base, p.xy, foot);
  if (place.edge <= 0.0) { return column; }
  let aux = galGasMap(base, maps.y, place);
  let dm = 0.5 * (da + db);
  if (aux.y + aux.z > 0.0) {
    let young = aux.z * place.edge;
    column.hii = max(0.0, young * galStepShare(da, db, h.x, galGaussCdf(db, h.x) - galGaussCdf(da, h.x), galGauss(da, h.x), galGauss(dm, h.x), galGauss(db, h.x), stepLen));
    column.dig = aux.y * place.edge * galStepShare(da, db, heights.dig, galExpCdfDiff(da, db, heights.dig), galExpP(da, heights.dig), galExpP(dm, heights.dig), galExpP(db, heights.dig), stepLen);
  }
  if (galHead(base, GALAXY_HEAD_PLACE).z <= 0.0) { return column; }
  let gas = galGasMap(base, maps.x, place);
  let least = min(column.leastH, h.w);
  let share = vec4f(
    galStepShare(da, db, least, galSech2CdfDiff(da, db, h.x), galSech2(da, h.x), galSech2(dm, h.x), galSech2(db, h.x), stepLen),
    galStepShare(da, db, least, galSech2CdfDiff(da, db, h.y), galSech2(da, h.y), galSech2(dm, h.y), galSech2(db, h.y), stepLen),
    galStepShare(da, db, least, galSech2CdfDiff(da, db, h.z), galSech2(da, h.z), galSech2(dm, h.z), galSech2(db, h.z), stepLen),
    galStepShare(da, db, least, galExpCdfDiff(da, db, h.w), galExpP(da, h.w), galExpP(dm, h.w), galExpP(db, h.w), stepLen),
  );
  let cavity = galCavity(base, p);
  let cold = ((gas.x + keeps * aux.w) * share.x + gas.y * share.y + gas.w * share.w) * place.edge;
  let warm = gas.z * share.z * place.edge;
  if (cold + warm + cavity.blend <= 1e-8) { return column; }
  let rise = misc.z;
  let ds = p.z - aux.x;
  let noiseZ = select(p.z, select(ds, sign(ds) * rise * (1.0 + log(max(abs(ds) / max(rise, 1e-5), 1.0))), abs(ds) > rise), rise > 0.0);
  let threads = galThreads(base, vec3f(p.xy, noiseZ), foot, select(foot, max(foot, cavity.wall), cavity.blend > 0.0));
  let extents = galHead(base, GALAXY_HEAD_MAP_EXTENTS);
  let calm = extents.z * exp(-min(extents.w * aux.z, 40.0));
  var dust = (cold * threads.fine + warm * mix(threads.fine, threads.first, calm)) * (1.0 - cavity.blend);
  var plain = (cold + warm) * (1.0 - cavity.blend);
  if (cavity.blend > 0.0) {
    let layer = dot(galSolarLayerColumn(base, cavity, pa.z, pb.z, stepLen, h.w), vec4f(1.0));
    plain += layer;
    dust += layer * threads.fine / max(threads.coarse, 1e-3);
  }
  column.dust = dust * cavity.factor;
  column.strand = threads.fine;
  column.deep = dot(gas, vec4f(1.0)) + keeps * aux.w;
  column.plain = plain * cavity.factor;
  return column;
}

// source: good-march vt-fill.wgsl radial and vertical dust around a galaxy, vertical mean exact.
fn galHaloColumn(base: u32, pa: vec3f, pb: vec3f, stepLen: f32, jitter: f32) -> f32 {
  let halo = galHead(base, GALAXY_HEAD_HALO_DUST);
  if (halo.z <= 0.0) { return 0.0; }
  let seg = pb - pa;
  let chord = galHaloChord(base, pa, seg);
  let begin = max(0.0, chord.x);
  let to = min(1.0, chord.y);
  if (to <= begin) { return 0.0; }
  let a = pa + seg * begin;
  let b = pa + seg * to;
  let p = mix(a, b, galHaloAt(base, a.z, b.z, jitter));
  let wisp = clamp(1.0 + 0.35 * volNoise(galOwnSide(base, p) * halo.w, 911u), 0.58, 1.42);
  return halo.z * exp(-min(length(p.xy) / 1.95, 40.0)) * galHaloMeanExp(base, a.z, b.z) * wisp * (to - begin) * stepLen;
}
