struct Contact {
  heightM: f32,
  spanM: f32,
  depthM: f32,
  rank: f32,
  grainM: f32,
  gap: f32,
  seed: u32,
  piece: u32,
}
var<private> grainRank: f32 = -1.0;
var<private> grainGap: f32 = 1.0;
var<private> grainId: u32;
var<private> grainSizeM: f32;

fn contactOf(r: MaterialRow) -> Contact {
  let spanM = select(max(r.relief, max(r.piece.x, r.piece.y)), 0.0, r.family == 0u);
  return Contact(heightM, spanM, r.relief, grainRank, grainSizeM, grainGap, r.seed, grainId);
}

// source: inverse area sampling. Each exposed layer occupies its own interval, largest grains first.
fn grainContact(id: u32, sizeM: f32, area: f32, cover: f32) {
  if (grainRank >= 0.0) { return; }
  grainId = id;
  let fraction = grainGap * area;
  if (cover > 0.5) { grainRank = 1.0 - grainGap + fraction * mr(id, 8); }
  grainGap -= fraction;
  grainSizeM = max(grainSizeM, sizeM);
}

fn contactShare(a: Contact, b: Contact, share: f32, p: vec3f, fp: f32) -> f32 {
  if (share <= 0.0 || share >= 1.0) { return share; }
  let grainM = max(a.grainM, b.grainM);
  let sizeM = select(max(a.spanM, b.spanM), grainM, grainM > 0.0);
  let seen = shows(sizeM, fp);
  if (seen <= 0.0) { return share; }
  let upper = b.grainM > a.grainM || (a.grainM == b.grainM && b.seed > a.seed);
  let rank = select(a.rank, b.rank, upper);
  let amount = select(1.0 - share, share, upper);
  var part = 0.0;
  if (rank >= 0.0) {
    // source: symmetric integration in rank space, bounded by the two ends of the unit interval
    let widthM = min(fp, 2.0 * min(amount, 1.0 - amount) * grainM);
    part = past_line((amount - rank) * grainM, widthM);
  } else {
    let gap = select(a.gap, b.gap, upper);
    let fill = clamp(1.0 - (1.0 - amount) / max(gap, 1e-6), 0.0, 1.0);
    let riseM = select(a.heightM - b.heightM, b.heightM - a.heightM, upper);
    // source: odds of exposure increase by one natural log unit per relief depth
    let odds = exp(clamp(-riseM / max(max(a.depthM, b.depthM), max(fp, 1e-6)), -16.0, 16.0));
    let exposed = fill / (fill + (1.0 - fill) * odds);
    part = patches(p, sizeM, exposed, fp, a.seed ^ b.seed);
  }
  return mix(share, select(1.0 - part, part, upper), seen);
}

fn mat_mixed(rows: vec4u, weights: vec4f, p: vec3f, n: vec3f, fp: f32, cause: Cause) -> Matter {
  var total = 0.0;
  var surface: Contact;
  var m: Matter;
  for (var i = 0u; i < 4u; i++) {
    let w = weights[i];
    if (rows[i] == NO_ROW || w <= 0.0) { continue; }
    let r = unpack_material(rows[i]);
    let one = surfaceMaterial(r, p, n, fp, mat_aged(r, mat_young(r, p, n, fp, cause), p, fp, cause));
    let next = contactOf(r);
    total += w;
    let part = contactShare(surface, next, w / total, p, fp);
    m = matter_over(m, one, part);
    let highM = mix(surface.heightM, next.heightM, part);
    if (part >= 0.5) { surface = next; }
    surface.heightM = highM;
  }
  heightM = surface.heightM;
  return m;
}
