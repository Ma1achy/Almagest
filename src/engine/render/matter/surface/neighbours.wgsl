struct GroundSupport { cell: vec3i, offsetM: vec3f, upper: vec3f }

// source: tensor product partition of unity across the two seam widths around each cell face
fn groundSupport(cell: vec3i, restM: vec3f) -> GroundSupport {
  let lower = floor((restM - GROUND_SEAM) / GROUND_CELL);
  let offsetM = restM - lower * GROUND_CELL;
  let upper = smoothstep(vec3f(-GROUND_SEAM), vec3f(GROUND_SEAM), offsetM - GROUND_CELL);
  return GroundSupport(cell + vec3i(lower), offsetM, upper);
}

fn supportCorner(i: u32) -> vec3i {
  return vec3i(i32(i & 1u), i32((i >> 1u) & 1u), i32(i >> 2u));
}

fn supportWeight(area: GroundSupport, corner: vec3i) -> f32 {
  let w = mix(1.0 - area.upper, area.upper, vec3f(corner));
  return w.x * w.y * w.z;
}

fn supportFrame(area: GroundSupport, corner: vec3i, altitudeM: f32) -> GroundFrame {
  let middleM = vec3f(0.5 * GROUND_CELL);
  var local = groundFrame(area.cell + corner, middleM, altitudeM);
  let d = area.offsetM - vec3f(corner) * GROUND_CELL - middleM;
  local.atM = vec3f(dot(d, local.basis[0]), dot(d, local.basis[1]), altitudeM);
  return local;
}

// source: weighted reservoir sampling with a draw independent of the grain's exposure rank
fn frameShare(next: Contact, share: f32, fp: f32) -> f32 {
  if (share >= 1.0 || next.grainM <= 0.0) { return share; }
  let selected = select(0.0, 1.0, mr(next.piece, 10) < share);
  return mix(share, selected, shows(next.grainM, fp));
}
