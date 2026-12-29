// The prims of a node, the halo's chord and fade, the layer about the Sun, cavities. Part of vt-sample.wgsl.
// ------------------------------------------------------------ prims
fn vt_prim_range(n: u32) -> vec2u {
  let w = vt_nodes[n].prims;
  return vec2u(w & 0xFFFFFu, w >> 20u);
}

fn vt_hii_range(n: u32) -> vec2u {
  let pr = vt_prim_range(n);
  if (pr.y == 0u) { return pr; }
  let flags = vt_prims_buf[pr.x].kind_flags;
  let begin = (flags >> 8u) & 0xfffu;
  return vec2u(pr.x + begin, ((flags >> 20u) & 0xfffu) - begin);
}

// Local Bubble cavity (local-ism.ts localCavity): multiplicative factor on every
// dust and gas channel, and the blend toward wall-scale detail near it.
// params: xyz centre in .centre; params = (in-plane semi-axis, north, south, shell width);
// params2 = (interior floor, detail wall, 0, 0). shell > 0: gas-bubble form.
// The solar layer of the prim that sets the blend (live clip.solar): amplitudes per
// phase (rows[0].xyz, rows[1].x), plane z (rows[1].y), sech^2 heights (rows[2].xyz).
struct VtCavity { f: f32, blend: f32, wall: f32, sol: vec4f, plane: f32, h: vec3f }
// Vertical profile of the circumgalactic dust (system row 15: y plane z, z scale
// height; dust-volume-deposit halo_density's exp(-|z|/.78)). C1.y stores the
// halo over this profile, so coarse bricks carry its vertical shape exactly.
fn vt_halo_profile(sys: u32, pl: vec3f) -> f32 {
  let r = vt_tables[vt_systems[sys].tables.x + VT_SYS_HALO];
  if (r.z <= 0.0) { return 1.0; }
  return exp(-abs(pl.z - r.y) / r.z);
}

// The halo's ellipsoid (system row 15: x in-plane semi-axis about the local
// origin, y centre z, w vertical semi-axis; x = 0: no bound), applied
// analytically: the bricks hold the halo unbounded, so its edge is never
// resampled by coarse texels. The dust fades out towards it as 1 - q^6 (q: share of the way from the middle), or a lens of light
// with a sharp rim stands round an edge-on disc. w below 0: cut hard there, as before.
fn vt_halo_inside(sys: u32, pl: vec3f) -> f32 {
  let r = vt_tables[vt_systems[sys].tables.x + VT_SYS_HALO];
  if (r.x <= 0.0) { return 1.0; }
  let q = vec3f(pl.xy / r.x, (pl.z - r.y) / max(abs(r.w), 1e-6));
  let s = dot(q, q);
  return select(0.0, select(1.0 - s * s * s, 1.0, r.w < 0.0), s < 1.0);
}
// Mean of vt_halo_inside over the part [ta, tb] of a chord (vt_halo_chord) of the ray's direction d: exact, by four points.
fn vt_halo_fade(sys: u32, d: vec3f, chord: vec2f, ta: f32, tb: f32) -> f32 {
  let r = vt_tables[vt_systems[sys].tables.x + VT_SYS_HALO];
  if (r.x <= 0.0 || r.w < 0.0) { return 1.0; }
  let half = max(0.5 * (chord.y - chord.x), 1e-30);
  let rd = d * vec3f(1.0 / r.x, 1.0 / r.x, 1.0 / max(r.w, 1e-6)) * half;
  // q^2 at the share u of the way from the chord's middle to its end: 1 there.
  let deep = min(dot(rd, rd), 1.0);
  let mid = (0.5 * (ta + tb) - 0.5 * (chord.x + chord.y)) / half;
  let u = mid + 0.5 * (tb - ta) / half * vec4f(-0.8611363116, -0.3399810436, 0.3399810436, 0.8611363116);
  let s = clamp(1.0 - deep * (1.0 - u * u), vec4f(0.0), vec4f(1.0));
  return dot(1.0 - s * s * s, vec4f(0.1739274226, 0.3260725774, 0.3260725774, 0.1739274226));
}
// Parameter interval [a, b] of the local ray o + d t inside the halo ellipsoid (b <= a: none).
fn vt_halo_chord(sys: u32, o: vec3f, d: vec3f) -> vec2f {
  let r = vt_tables[vt_systems[sys].tables.x + VT_SYS_HALO];
  if (r.x <= 0.0) { return vec2f(-1e30, 1e30); }
  let s = vec3f(1.0 / r.x, 1.0 / r.x, 1.0 / max(abs(r.w), 1e-6));
  let ro = (o - vec3f(0.0, 0.0, r.y)) * s;
  let rd = d * s;
  let aa = max(dot(rd, rd), 1e-30);
  let bb = dot(ro, rd);
  let disc = bb * bb - aa * (dot(ro, ro) - 1.0);
  if (disc <= 0.0) { return vec2f(1.0, 0.0); }
  let root = sqrt(disc);
  return vec2f((-bb - root) / aa, (-bb + root) / aa);
}

// Per-phase density of the solar layer's share at local z (lifted: the system's height hw).
fn vt_solar_layer(cav: VtCavity, z: f32, hw: f32) -> vec4f {
  let d = z - cav.plane;
  let h = max(cav.h, vec3f(1e-6));   // a cavity without a layer has zero rows
  return cav.blend * cav.sol * vec4f(vt_sech2(d, h.x), vt_sech2(d, h.y), vt_sech2(d, h.z), vt_expp(d, max(hw, 1e-6)));
}

// The node looked at last, how many cavities it has, and the first of them (a scene has one a galaxy).
var<private> vt_cav_node: u32 = 0xFFFFFFFFu;
var<private> vt_cav_n: u32 = 0u;
struct VtCavityRows { centre: vec3f, params: vec4f, inner: vec2f, amp: vec3f, plane: vec2f, heights: vec3f }
var<private> vt_cav_centre: vec3f;
var<private> vt_cav_params: vec4f;
var<private> vt_cav_inner: vec2f;
var<private> vt_cav_amp: vec3f;
var<private> vt_cav_plane: vec2f;
var<private> vt_cav_heights: vec3f;
fn vt_cavity_rows(i: u32) -> VtCavityRows {
  let q = vt_prims_buf[i];
  return VtCavityRows(q.centre, q.params, q.params2.xy, q.rows[0], q.rows[1].xy, q.rows[2]);
}
fn vt_cavity_of(n: u32) {
  if (n == vt_cav_node) { return; }
  vt_cav_node = n;
  vt_cav_n = 0u;
  let pr = vt_prim_range(n);
  // The builder lists a node's cavities first.
  for (var i = 0u; i < pr.y; i++) {
    if ((vt_prims_buf[pr.x + i].kind_flags & 0xFFu) != VT_PRIM_CAVITY) { break; }
    vt_cav_n += 1u;
  }
  if (vt_cav_n > 0u) {
    let c = vt_cavity_rows(pr.x);
    vt_cav_centre = c.centre; vt_cav_params = c.params; vt_cav_inner = c.inner;
    vt_cav_amp = c.amp; vt_cav_plane = c.plane; vt_cav_heights = c.heights;
  }
}
fn vt_cavity(n: u32, pl: vec3f) -> VtCavity {
  var r = VtCavity(1.0, 0.0, 1e20, vec4f(0.0), 0.0, vec3f(1.0));
  vt_cavity_of(n);
  for (var i = 0u; i < vt_cav_n; i++) {
    var q = VtCavityRows(vt_cav_centre, vt_cav_params, vt_cav_inner, vt_cav_amp, vt_cav_plane, vt_cav_heights);
    if (i > 0u) { q = vt_cavity_rows(vt_prim_range(n).x + i); }
    let d = pl - q.centre;
    let a = q.params.x;
    var f = 1.0;
    if (q.params.w > 0.0) {
      let rr = length(vec2f(length(d.xy) / a, d.z / select(q.params.z, q.params.y, d.z > 0.0)));
      if (rr == 0.0) { f = 0.0; } else {
        let off = length(d) * (1.0 - 1.0 / rr);
        let hw = 0.5 * q.params.w;
        f = smoothstep(-hw, hw, off);
      }
    } else {
      let s = sqrt(dot(d.xy, d.xy) / (a * a) + d.z * d.z / (q.params.y * q.params.y));
      f = mix(q.inner.x, 1.0, smoothstep(0.8, 1.2, s));
    }
    r.f *= f;
    let b = 1.0 - smoothstep(a, 2.0 * a, length(d.xy));
    if (b > r.blend) { r.blend = b; r.wall = q.inner.y; r.sol = vec4f(q.amp, q.plane.x); r.plane = q.plane.y; r.h = q.heights; }
  }
  return r;
}

const VT_OPEN_MAX: u32 = 512u;
var<private> vt_open: array<u32, 512>;

fn vt_prim_ord(q: VtPrim, sys_idx: u32, local_idx: u32) -> u32 {
  return (sys_idx << 12u) | select(0u, (q.kind_flags >> 8u) & 0xFFFu, local_idx > 0u);
}

fn vt_open_push(count: u32, ord: u32, slot: u32) -> u32 {
  let key = (ord << 20u) | (slot & 0xFFFFFu);
  var j = count;
  while (j > 0u) {
    if (vt_open[j - 1u] <= key) { break; }
    vt_open[j] = vt_open[j - 1u];
    j -= 1u;
  }
  vt_open[j] = key;
  return count + 1u;
}

fn vt_group_miss(q: VtPrim, ol: vec3f, dl: vec3f, begin: f32, t0: f32, t1: f32, fp0: f32, fp_rate: f32, lw: f32, want: u32) -> u32 {
  let mask = u32(q.params.w);
  let skip = u32(q.params.z);
  if ((mask & want) == 0u) { return skip; }
  let oc = ol - q.centre;
  let vv = max(dot(dl, dl), 1e-30);
  let tc = -dot(oc, dl) / vv;
  let lo = select(t0, -1e30, (mask & (1u << VT_PRIM_CLOUD)) != 0u && t0 <= begin);
  let near = oc + clamp(tc, lo, t1) * dl;
  let r0 = q.params.x;
  let k_fp = q.params.y;
  var lim = r0;
  if (k_fp > 0.0) {
    let speed = sqrt(vv);
    let beta = k_fp * fp_rate * lw / speed;
    let t_fp = (max(max(tc, t1), 0.0) + (r0 + k_fp * max(fp0, 0.0) * lw) / speed) / max(1.0 - beta, 0.25);
    lim += k_fp * max(fp0 + fp_rate * t_fp, 0.0) * lw;
  }
  return select(0u, skip, dot(near, near) > lim * lim);
}
