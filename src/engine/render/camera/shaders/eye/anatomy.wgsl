struct Lid {
  turn: vec2f,
  corners: vec2f,
  margin_at: u32,
  thickness: f32,
  fold: f32,
  plate: f32,
  passes: vec3f,
  roots: f32,
  lashes: vec2f,
}

struct Lash {
  at: vec3f,
  radius: f32,
  along: vec3f,
  span: f32,
  lid: u32,
  hair: u32,
  far_radius: f32,
}

fn lid_count() -> u32 { return u32(anatomy[0].x); }
fn lash_count() -> u32 { return u32(anatomy[0].z); }
fn lash_near_count() -> u32 { return u32(anatomy[0].w); }
fn pupil_radius() -> f32 { return anatomy[2].x; }
fn window_mm() -> f32 { return anatomy[2].y; }
fn toward() -> vec2f { return anatomy[2].zw; }

fn lid_of(i: u32) -> Lid {
  let at = u32(anatomy[1].x) + i * 4u;
  let a = anatomy[at];
  let b = anatomy[at + 1u];
  let c = anatomy[at + 2u];
  let d = anatomy[at + 3u];
  return Lid(a.xy, a.zw, u32(b.x), b.y, b.z, b.w, c.xyz, c.w, d.xy);
}

fn lash_of(i: u32) -> Lash {
  let at = u32(anatomy[1].z) + i * 3u;
  let a = anatomy[at];
  let b = anatomy[at + 1u];
  let c = anatomy[at + 2u];
  return Lash(a.xyz, a.w, b.xyz, b.w, u32(c.x), u32(c.y), c.z);
}

fn along_lid(lid: Lid, p: vec2f) -> vec2f {
  return vec2f(p.x * lid.turn.y - p.y * lid.turn.x, dot(p, lid.turn));
}

fn margin_of(lid: Lid, u: f32) -> vec4f {
  let last = anatomy[3].x - 1.0;
  let place = clamp((u - lid.corners.x) / (lid.corners.y - lid.corners.x), 0.0, 1.0) * last;
  let k = min(u32(place), u32(last) - 1u);
  return mix(anatomy[lid.margin_at + k], anatomy[lid.margin_at + k + 1u], place - f32(k));
}

fn edge(distance: f32, soft: f32) -> f32 {
  return smoothstep(-0.5, 0.5, distance / soft);
}

fn pupil_opening(p: vec2f, soft: f32) -> f32 {
  var open = 0.0;
  let radius = pupil_radius();
  for (var i = 0u; i < u32(anatomy[0].y); i++) {
    let a = anatomy[u32(anatomy[1].y) + i * 2u];
    let b = anatomy[u32(anatomy[1].y) + i * 2u + 1u];
    let d = p / radius - a.xy;
    let q = vec2f(d.x * b.y + d.y * b.z, d.y * b.y - d.x * b.z) / a.zw;
    let r = pow(pow(abs(q.x), b.x) + pow(abs(q.y), b.x), 1.0 / b.x);
    let slope = max(length(q / a.zw) / max(length(q), 1e-6), 1e-6);
    open = max(open, edge((1.0 - r) / slope * radius, soft));
  }
  return open;
}

fn lid_gap(lid: Lid, p: vec2f, slope: vec2f) -> vec3f {
  var margin = margin_of(lid, along_lid(lid, p).x);
  let inner = along_lid(lid, p + slope * margin.y);
  margin = margin_of(lid, inner.x);
  let outer = along_lid(lid, p + slope * margin.w);
  return vec3f(margin.x - along_lid(lid, p + slope * margin.y).y, margin_of(lid, outer.x).z - outer.y, inner.x);
}

fn lid_shade(lid: Lid, p: vec2f, slope: vec2f, soft: f32) -> f32 {
  let gap = lid_gap(lid, p, slope);
  return 1.0 - edge(gap.x, soft) * edge(gap.y, soft);
}
