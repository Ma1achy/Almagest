// Smooth starlight, the rules of a step, and starlight in front of and behind the tree. Part of dust-volume-march.wgsl.
// Luminance moments of the emission over depth: sum w, w t, about dv_ref
// (the ray's entry).
var<private> dv_mom: vec2<f32>;
// Light of compact sources as it reaches the eye: its sum and its sum times
// depth. They lie at a depth of their own, before or behind the dust around.
var<private> dv_glow: vec2<f32>;
var<private> dv_ref: f32;
fn dv_lum(c: vec3f) -> f32 { return (c.x + c.y + c.z) / 3.0; }
fn dv_places(scale: f32) -> vec4f {
  return vec4f(dv_glow.y / max(dv_glow.x, 1e-30), dv_glow.x * scale, dv_mom.x * scale, select(0.0, dv_ref + dv_mom.y / max(dv_mom.x, 1e-30), dv_mom.x > 0.0));
}
override DV_APART: bool = false;
var<private> m_small: Light;
var<private> dv_apart: vec3f;
var<private> dv_apart_t: vec2f;
fn dv_take_apart(add: Light, through: Light, t: f32) -> Light {
  if (!DV_APART || !l_any(m_small)) { return add; }
  let e = l_show(l_mul(through, m_small));
  dv_apart += e;
  dv_apart_t += dv_lum(e) * vec2f(1.0, t);
  let rest = add - m_small;
  m_small = l_zero();
  return rest;
}
fn dv_shine(c: Light, t: f32) { if (DV_APART) { m_small += c; } dv_glow += dv_lum(l_show(l_mul(m_trans, c))) * vec2f(1.0, t); }
fn dv_moment(c: Light, t: f32) {
  let w = dv_lum(l_show(c));
  let x = t - dv_ref;
  dv_mom += vec2f(w, w * x);
}

// Where galaxy i can shine: the ellipsoid of in-plane radius cfg.w that both
// spheroids fade to zero on (stellar-volume.ts spheroidFit; the discs end well
// inside). Returns the scale that makes it a sphere. A box would start
// neighbouring rays at a face, and its edges would show in the outer light.
// #wraps star_bound
fn star_bound(i: u32) -> vec3f {
  return vec3f(1.0, 1.0, 1.0 / clamp(max(clips[i].halo.y, clips[i].bulge.y), 0.2, 1.0));
}
fn star_chord(i: u32, eye: vec3f, dir: vec3f) -> vec2f {
  let k = star_bound(i);
  let a = view_position(i, eye) * k; // eye relative to the camera origin
  let u = vec3f(dot(dir, clips[i].lv[0].xyz), dot(dir, clips[i].lv[1].xyz), dot(dir, clips[i].lv[2].xyz)) * k;
  let inv = 1.0 / dot(u, u);
  let tc = -dot(a, u) * inv;
  let c = a + u * tc;
  let h2 = (clips[i].cfg.w * clips[i].cfg.w - dot(c, c)) * inv;
  if (h2 <= 0.0) { return vec2f(1e20, -1e20); }
  return vec2f(tc - sqrt(h2), tc + sqrt(h2));
}

// Unresolved starlight (band emissivity per unit volume) at p, filtered to
// the footprint fp.
fn star_emis(p: vec3f, fp: f32) -> Light {
  var j=l_zero();
  for(var i=0u;i<u32(clips[0].cfg.z);i++){
    stellar_sys=i;
    let q=view_position(i,p);
    let lw=length(clips[i].lv[0].xyz);
    if(length(q*star_bound(i))<=clips[i].cfg.w){j+=star_local(q,fp*lw,p)*lw*lw*lw;}
  }
  return j;
}
// The eye as an offset from the camera origin: ahead of it by the axial shift (camera_eye_world_3d less the origin).
fn dv_eye() -> vec3f { return u_acc.at.xyz + obs.screen_cfg.z * obs.cam_r2.xyz; }
// #wraps star_local
fn star_local(p: vec3f, fp: f32, world: vec3f) -> Light {
  let r = clips[stellar_sys].cfg.w;
  var surf = vec4f(0.0);
  let h = max(0.01, clips[stellar_sys].disc.w);
  var lay = vec4f(0.0, 0.0, 1.0, 1.0);
  var own = vec4f(0.0, 1.0, 0.0, 1.0);
  if (abs(p.z) < 8.0 * h + fp + clips[stellar_sys].shape.z) {
    let uv = (p.xy / r + 1.0) * 0.5;
    if (all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0))) {
      let n = f32(textureDimensions(t_star).x);
      let level = log2(max(fp * n / (2.0 * r), 1.0));
      surf = textureSampleLevel(t_star, s_star, uv, 2 * i32(stellar_sys), level);
      lay = textureSampleLevel(t_star_layers, s_star, uv, i32(stellar_sys), 0.0);
      if (surf.y + surf.z > 0.0) { own = own_layer(surf.yz, textureSampleLevel(t_star, s_star, uv, 2 * i32(stellar_sys) + 1, level), lay); }
    }
  }
  // The disc's stars near the eye are drawn one by one (subsystems/near-groups.ts); the field keeps the rest.
  let reach = clips[stellar_sys].shape.w;
  if (reach > 0.0) {
    let d = length(world - dv_eye()) * reach;
    if (d < 1.0) {
      let x = sqrt(d) * 15.0;
      let i = min(u32(x), 14u);
      surf = vec4f(surf.x, surf.yz * mix(clips[stellar_sys].near[i], clips[stellar_sys].near[i + 1u], x - f32(i)).yz, surf.w);
      dv_drawn = x;
    }
  }
  let light = stellar_emissivity(p, fp, fp, surf, lay, own);
  dv_drawn = -1.;
  return light;
}

// Depth of the drawn bands against V. The column is always carried as tau_V;
// `hi` and `lo` are the most and least opaque band's extinction over it.
// `scale` is 1 for every band the dust alone sets (k <= DV_BAND_K_DUST), and
// grows past it (gas below 912 A), so that rules written in tau_V can be read
// in the depth the picture sees. A step rule that follows the band belongs
// here too.
struct DvBandDepth { hi: f32, lo: f32, scale: f32 }
const DV_BAND_K_DUST: f32 = 6.0;
fn dv_band_depth(k: Light) -> DvBandDepth {
  let hi = l_hi(k);
  return DvBandDepth(hi, l_lo(k), max(hi / DV_BAND_K_DUST, 1.0));
}

// Extinction over tau_V that spans, blocks and tile classes are judged by. A
// span nearly clear in every band is read as one smooth column, without the
// gas's structure. That is sound where dust only absorbs, not where a clear band
// draws the gas itself (21 cm, free-free, far-infrared dust). A view with such
// a custom band (vt_tables[VT_FRAME_STEPS].x = 1, host.ts writeFrame) is judged no clearer
// than V.
fn dv_step_k(k: Light) -> f32 { return max(l_hi(k), vt_tables[VT_FRAME_STEPS].x); }

// Crossing levels recorded during the march, in tau_V: 24 from 0.002 to 22
// (0.002 * 1.5^j). When a band is more opaque than dust makes it the first
// level falls by `scale` and the ratio widens, so the same 24 reach from its
// surface to the depth where the clearer bands end.
const DV_CROSS: u32 = 24u;
var<private> dv_cross_first: f32 = 0.002;
var<private> dv_cross_ratio: f32 = 1.5;
fn dv_cross_begin() {
  let s = dv_band_depth(l_ext_most()).scale;
  dv_cross_first = 0.002 / s;
  dv_cross_ratio = select(1.5, 1.5 * pow(s, 1.0 / 23.0), s > 1.0);
}
fn dv_cross_level(j: u32) -> f32 { return dv_cross_first * pow(dv_cross_ratio, f32(j)); }
// Hang guard (counted: step-cap hits are telemetry, never a correctness device).
const DV_MAX_STEPS: u32 = 8192u; // dust reads
const DV_MAX_GAP: u32 = 1024u;   // steps of starlight alone
// Spans of a ray through one galaxy (ks_dense1); one cut short there is counted (vt_stats.single_cut).
const KS_MAX_SPANS: u32 = 256u;
// A step cut short by a cell edge goes on in the next cell: 'left' is its
// remaining length in ray t. Restarting there would put neighbouring rays on
// one sampling pattern, which aliases against the tightly wound dust near the
// centre as vertical ripples (frame averaging keeps them). Joining a short
// remainder to the next step would be a jump that draws a visible edge.
fn dv_plan(step_t: f32, left: f32) -> f32 {
  return select(step_t, clamp(left, 0.05 * step_t, step_t), left > 0.0);
}
// The reads of this ray's next step (dust-reads.wgsl). `smooth_k`: its dust a unit length without the noise, from the read before.
// What is in front counts without the noise too: the depth met jumps with the jitter, and with it the count.
fn dv_reads(smooth_k: f32, step_w: f32, fp: f32) -> u32 { return dv_reads_by(smooth_k, step_w, fp, u_acc.cfg.zw); }
// `rule` = share, most: cfg.zw, and inside a glowing region cell.yz (volume/reads.ts).
fn dv_reads_by(smooth_k: f32, step_w: f32, fp: f32, rule: vec2f) -> u32 {
  let k = l_ext();
  let shows = l_hi(l_mul(k, l_attn(k, m_smooth, 60.0))) * smooth_k * step_w * obs.flux_cfg.w;
  m_smooth += smooth_k * step_w;
  return dust_reads(shows, step_w / max(fp, 1e-30), rule.x, rule.y);
}

// Least-opaque-band extinction rate of this ray (dv_termination_rate).
var<private> occ_k: f32;
// The stellar step grows fourfold as that band's transmittance falls from
// 1/4 to 1/16: whatever lies behind contributes at most that fraction.
fn occ_grow(tau: f32) -> f32 { return clamp(0.25 * exp(occ_k * tau), 1., 4.); }

// The stellar grid voxel (xy) of the level holding p: the scale the
// march steps at there (the levels grow away from the galaxy centre, as
// the content does; finer detail is prefiltered to the step).
// #wraps level_w
fn dv_level_w(p:vec3f)->f32{
  var w=1e20;
  for(var i=0u;i<u32(clips[0].cfg.z);i++){
    w=min(w,local_level(i,view_position(i,p))/length(clips[i].lv[0].xyz));
  }
  return w;
}
fn local_level(i:u32,p:vec3f)->f32{
  let q = abs(p);
  let inv_base = 1.0 / (61.44 * clips[i].lv[0].w);
  let uz = 4.0 * q.z * inv_base;
  let dz = min(uz, sqrt(8.0 * uz));
  let uxy = max(q.x, q.y) * inv_base;
  return clips[i].lv[0].w * clamp(max(uxy, dz), 1.0, 32.0);
}

// ------------------------------------------------------------ span-outside bounds & outer star gap
// Used ONLY by ks_classify, ks_light, and ks_denseN (plus stateless ks_star_gap_outer
// outside ks_dense1's inner loop). Zero live registers added to ks_dense1's inner dust loop.

// Length over which a spheroid's density changes along the ray. `edge`: the density
// subtracted at its bound over the normalization; near there the rest falls faster.
fn ks_star_ps_scale(q: vec3f, u: vec3f, re: f32, flat: f32, n_idx: f32, bn: f32, slope: f32, edge: f32) -> f32 {
  let inv_f = 1.0 / max(flat, 0.1);
  let inv_r = 1.0 / max(re, 1e-4);
  let a = vec3f(q.xy, q.z * inv_f) * inv_r;
  let v = vec3f(u.xy, u.z * inv_f) * inv_r;
  let vv = dot(v, v);
  if (vv <= 1e-24) { return 1e20; }
  let R = max(length(a), 0.1);
  let V = sqrt(vv);
  let bp = bn * pow(R, 1.0 / max(n_idx, 0.5));
  let left = max(1.0 - edge * exp(min(bp + slope * log(R), 80.0)), 0.05);
  let alpha = (slope + bp / max(n_idx, 0.5)) / left;
  return R / (V * sqrt(alpha * alpha + 2.0 * alpha));
}

// Stateless outer stellar gap: skips intergalactic voids between the galaxies' star_chord spans
// and integrates smooth outer Prugniel-Simien halos/bulges with curvature-bounded 2-point GL.
// Zero persistent var<private> arrays live across any dust march loop.
fn ks_star_gap_outer(eye: vec3f, dir: vec3f, d_len: f32, begin: f32, end: f32, tau: f32, jitter: f32) -> Light {
  if (end <= begin) { return l_zero(); }
  let n = u32(clips[0].cfg.x);
  let n_gal = min(u32(clips[0].cfg.z), 4u);
  var gt0 = vec4f(1.0);
  var gt1 = vec4f(0.0);
  for (var g = 0u; g < n_gal; g++) {
    let c = star_chord(g, eye, dir);
    let ta = max(begin, c.x);
    let tb = min(end, c.y);
    if (tb > ta) { gt0[g] = ta; gt1[g] = tb; }
  }
  let fp_rate = 2.0 * d_len / obs.reserved0.y;
  let atten = m_trans;
  let grow = 2.0 * occ_grow(tau);
  let inv_dlen = 1.0 / d_len;
  var j = l_zero();
  var t = begin;
  for (var i = 0u; i < DV_MAX_GAP && t < end; i++) {
    var seg_end = end;
    var in_box = false;
    var next_enter = end;
    for (var g = 0u; g < n_gal; g++) {
      let a = gt0[g];
      let b = gt1[g];
      if (b <= a) { continue; }
      if (t >= a && t < b) {
        in_box = true;
        seg_end = min(seg_end, b);
      } else if (a > t) {
        next_enter = min(next_enter, a);
        seg_end = min(seg_end, a);
      }
    }
    if (!in_box) {
      t = min(next_enter, end);
      continue;
    }
    let fp = max(t + obs.screen_cfg.z, 0.0) * fp_rate;
    let step = max(grow * dv_level_w(eye + dir * t) * inv_dlen, fp * inv_dlen) * u_acc.cfg.y;
    if (seg_end - t > 2.2 * step) {
      var smooth_outer = true;
      var t_lim = seg_end;
      var l_char = 1e20;
      for (var g = 0u; g < n_gal; g++) {
        if (!(t >= gt0[g] && t < gt1[g])) { continue; }
        if (clips[g].spheroid.w > 0.0) { continue; }
        let qt = view_position(g, eye + dir * t);
        let ug = vec3f(dot(dir, clips[g].lv[0].xyz), dot(dir, clips[g].lv[1].xyz), dot(dir, clips[g].lv[2].xyz));
        let h = max(0.01, clips[g].disc.w);
        let z_guard = clips[g].shape.z + 14.0 * h + 0.15;
        let halo = clips[g].halo;
        let r_halo = length(vec3f(qt.xy, qt.z / max(halo.y, 0.2))) / max(halo.x, 0.1);
        if (abs(qt.z) <= z_guard || r_halo < 0.6) { smooth_outer = false; break; }
        if (qt.z > z_guard && ug.z < -1e-9) {
          t_lim = min(t_lim, t + (z_guard - qt.z) / ug.z);
        } else if (qt.z < -z_guard && ug.z > 1e-9) {
          t_lim = min(t_lim, t + (-z_guard - qt.z) / ug.z);
        }
        let fit_h = clips[g].halo_fit;
        var lh = ks_star_ps_scale(qt, ug, halo.x, halo.y, halo.z, fit_h.x, fit_h.y, fit_h.w / fit_h.z);
        let s_try = min(3.0 * lh, t_lim - t);
        let ah = vec3f(qt.xy, qt.z / max(halo.y, 0.2));
        let vh = vec3f(ug.xy, ug.z / max(halo.y, 0.2));
        let vhv = dot(vh, vh);
        if (vhv > 1e-24 && dot(ah, vh) < 0.0) {
          let sc = clamp(-dot(ah, vh) / vhv, 0.0, s_try);
          lh = min(lh, ks_star_ps_scale(qt + ug * sc, ug, halo.x, halo.y, halo.z, fit_h.x, fit_h.y, fit_h.w / fit_h.z));
        }
        l_char = min(l_char, lh);
        let bulge = clips[g].bulge;
        if (bulge.w < 0.999) {
          let re = max(0.025, bulge.x);
          let flat = max(0.2, bulge.y);
          let fit_b = clips[g].spheroid.xyz;
          var lb = ks_star_ps_scale(qt, ug, re, flat, bulge.z, fit_b.x, fit_b.y, halo.w / fit_b.z);
          let ab = vec3f(qt.xy, qt.z / flat);
          let vb = vec3f(ug.xy, ug.z / flat);
          let vbv = dot(vb, vb);
          if (vbv > 1e-24 && dot(ab, vb) < 0.0) {
            let sc = clamp(-dot(ab, vb) / vbv, 0.0, min(3.0 * lb, t_lim - t));
            lb = min(lb, ks_star_ps_scale(qt + ug * sc, ug, re, flat, bulge.z, fit_b.x, fit_b.y, halo.w / fit_b.z));
          }
          l_char = min(l_char, lb);
        }
      }
      let dt_macro = min(3.0 * l_char, t_lim - t);
      if (smooth_outer && dt_macro > 2.2 * step) {
        let t1 = t + 0.211324865 * dt_macro;
        let t2 = t + 0.788675135 * dt_macro;
        let hw = 0.5 * dt_macro * d_len;
        let fp1 = max(max(t1 + obs.screen_cfg.z, 0.0) * fp_rate, u_acc.cfg.x * hw);
        let fp2 = max(max(t2 + obs.screen_cfg.z, 0.0) * fp_rate, u_acc.cfg.x * hw);
        let add1 = star_emis(eye + dir * t1, fp1) * hw;
        let add2 = star_emis(eye + dir * t2, fp2) * hw;
        j += add1 + add2;
        dv_moment(l_mul(add1, atten), t1);
        dv_moment(l_mul(add2, atten), t2);
        t += dt_macro;
        continue;
      }
    }
    let dt = min(step, seg_end - t);
    let tm = t + jitter * dt;
    let add = star_emis(eye + dir * tm, max(fp, u_acc.cfg.x * dt * d_len)) * (dt * d_len);
    j += add;
    dv_moment(l_mul(add, atten), tm);
    t += dt;
  }
  return l_mul(j, atten);
}
