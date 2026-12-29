// The general sample, its extinction and light, and the prims of a span. Part of vt-sample.wgsl.
// ------------------------------------------------------------ sampling
// Pure in (p, fp, epoch): never residency (a miss is counted, gate 0) or history.
fn vt_sample(s: VtSpan, p: vec3f, fp: f32, mask: u32) -> VtPhys {
  var unused: VtNode;
  return vt_sample_page(s, p, fp, mask, unused, false);
}

// The span node is the first directory entry. If it owns a resident
// brick and the sample resolves below this leaf, the entire owner lookup
// reduces to that entry. Recheck containment because vt_next nudges the
// entry point, and mip selection because the footprint grows along a ray.
// All other cases retain the exact level blend, ancestor and miss rules.
fn vt_sample_page(s: VtSpan, p: vec3f, fp: f32, mask: u32, page: VtNode, cached: bool) -> VtPhys {
  var x: VtPhys;
  x.p = p;
  x.sys = select(0u, s.sys[0], s.n > 0u);
  x.phi = vec2f(1.0);
  x.neb = vec4f(0.0); var bound=1e30;
  for (var k = 0u; k < s.n; k++) {
    let sys = s.sys[k];
    vt_load(sys);
    let lw = vt_local_per_world(sys);
    vt_hint_dl=vt_dir_to_local(sys,world_direction);
    let at = vt_dir_to_local(sys, p);
    let pl = at + vt_origin(sys);
    let fpl = max(fp, vt_frame.pix.y) * lw;
    let lev = vt_level(fpl, sys);
    let lv = i32(floor(lev));
    let direct = cached && k == 0u && page.child == 0u && vt_node_level(page) < lv &&
      (page.dust & VT_RESIDENT) != 0u && (page.dust & VT_SLOT_MASK) != VT_NO_SLOT && vt_contains(page, pl);
    var n = s.node[k] + 0u;
    var up = VT_NO_PARENT;
    var w = 0.0;
    if (!direct) {
      n = vt_locate(sys, n, pl, lv);
      if (n == VT_NONE) { continue; }
      let node = vt_nodes[n];
      up = vt_node_parent(node);
      if (vt_node_level(node) == lv && up != VT_NO_PARENT && lev < f32(vt_max_level(sys))) {
        w = 1.0 - (lev - f32(lv));
      }
    }
    if ((mask & (VT_DUST | VT_NEB)) != 0u) {
      var halo_c1 = 0.0;
      if (direct) { halo_c1 = vt_read_page(page, pl); }
      else { halo_c1 = vt_fetch_dust(n, pl); }
      if (w > 0.0) {
        halo_c1 = mix(halo_c1, vt_fetch_dust(up, pl), w);
      }
      let gh = vt_gas_direct_with_heights(sys, pl, fpl);
      let gd = gh.gd;
      let hs = gh.hs;
      bound=min(bound,max(vt_hint.z*vt_hint.y,0.5*vt_hint.x));
      let d = gd.d;
      let h = hs.h;
      let cav = vt_cavity(s.node[k], pl);
      // Phi multiplies the map's share ((1 - blend) x the bricks); inside the
      // Local Bubble's blend radius the plane-parallel solar layer's share keeps only
      // structure below the wall scale (Phi / Phi_wall), so the large modes cannot
      // evacuate the wall (live dust-volume-march).
      var phi = vec2f(1.0);
      var detail = vec2f(1.0);
      if ((mask & VT_GAMER) != 0u && (mask & VT_DUST) != 0u) {
        let pair = dust_pair(dust_point(at, pl.z - d), vec2f(fpl, max(fpl, cav.wall)));
        phi = pair.xz;
        detail = pair.xz / max(vec2f(1e-3), pair.yw);
      }
      if (k == 0u) { x.phi = vec2f(mix(phi.x, detail.x, cav.blend), phi.x); }
      if ((mask & VT_DUST) != 0u) {
        let s0 = vt_sech2(d, h.x);
        let w_map = phi.x * (1.0 - cav.blend);
        let kap = vec4f(gd.a.x * s0, gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z), gd.a.w * vt_expp(d, h.w)) * vt_phase_phi(phi, gd.calm) * (1.0 - cav.blend);
        var layer = vec4f(0.0);
        if (cav.blend > 0.0) { layer = vt_solar_layer(cav, pl.z, hs.h.w) * vt_phase_phi(detail, gd.calm); }
        x.kappa += (kap + layer) * (cav.f * lw);
        x.kappa_clumped += gd.clumped * s0 * w_map * cav.f * lw;
        // Circumgalactic dust is not part of the disc ISM the Local Bubble evacuates (live).
        x.kappa_halo += halo_c1 * vt_halo_profile(sys, pl) * vt_halo_inside(sys, pl) * lw;
      }
      if ((mask & VT_NEB) != 0u) {
        let l3 = lw * lw * lw;
        x.neb += vec4f(gd.young * vt_gauss(d, h.x) * l3, gd.dig * vt_expp(d, hs.dig) * l3, 0.0, 0.0);
      }
    }
  }
  // #part page_sample
  vt_hint=vec3f(0,1,bound); if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }
  // #end page_sample
  return x;
}

// Extinction per world unit in the picture's three bands, of dust in galaxy sys.
fn vt_kappa3(sys: u32, x: VtPhys) -> vec3f {
  let f = vt_band(sys, VT_BAND_EXT);
  let total = x.kappa.x + x.kappa.y + x.kappa.z + x.kappa.w + x.kappa_clumped + x.kappa_halo;
  return total * f.xyz * f.w;
}

// Normalised to a mean of 1 over the sphere (the deposit's convention).
fn vt_hg(c: f32, g: f32) -> f32 {
  let g2 = g * g;
  let d = max(1.0 + g2 - 2.0 * g * c, 1e-6);
  return (1.0 - g2) / (d * sqrt(d));
}

// Volume emissivity of the gas toward the viewer (per band). The dust's own
// light comes from the starlight tables (starlight.wgsl).
fn vt_emit3(x: VtPhys, mask: u32) -> vec3f { return select(vec3f(0.0), neb_emit3(x.neb), (mask & VT_NEB) != 0u); }

// Unresolved fraction per age bin and band (8.2). Stars enter the tree in S3:
// until then every bin is fully unresolved (and holds no mass).
fn vt_handoff3(x: VtPhys, fp: f32) -> array<vec3f, 8> {
  return array<vec3f, 8>(vec3f(1.0), vec3f(1.0), vec3f(1.0), vec3f(1.0), vec3f(1.0), vec3f(1.0), vec3f(1.0), vec3f(1.0));
}

// Closed-form prim columns in [s.t0, s.t1), t-ordered. Named clouds are
// Gaussian ellipsoids: tau = tau0/s_min |d| e^(-q/2) / |M d| at closest
// approach, times the field's detail below the cloud: Phi(fine) / Phi(coarse),
// two conditional means of one field (no square root, no clamp). It is
// meant to redistribute the cloud's measured column, but Phi(coarse) is not
// exactly the conditional mean of Phi(fine): clouds keep 0.72-1.05 of their
// mass on the brick gate's sightlines (ruling 3 open: per-cloud normaliser).
var<private> vt_hit_ord: array<u32, 16>;
fn vt_prims(s: VtSpan, ray: VtRay, hits: ptr<function, VtPrimHits>) -> u32 {
  (*hits).n = 0u;
  let want = (1u << VT_PRIM_CLOUD) | (1u << VT_PRIM_CLUSTER);
  for (var k = 0u; k < s.n; k++) {
    let sys = s.sys[k];
    vt_load(sys);
    let lw = vt_local_per_world(sys);
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    let pr = vt_prim_range(s.node[k]);
    for (var i = 0u; i < pr.y; i++) {
      let q = vt_prims_buf[pr.x + i];
      let kind = q.kind_flags & 0xFFu;
      if (kind == VT_PRIM_GROUP) { i += vt_group_miss(q, ol, dl, ray.t0, s.t0, s.t1, ray.fp0, ray.fp_rate, lw, want); continue; }
      if (kind != VT_PRIM_CLOUD && kind != VT_PRIM_CLUSTER) { continue; }
      let ord = vt_prim_ord(q, k, i);
      let m = q.rows;
      // u(t) = M (o + t d - c), M's rows stored as the matrix columns (explicit dots).
      let oc = ol - q.centre;
      let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
      let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
      let vv = max(dot(v, v), 1e-30);
      let ts = -dot(u0, v) / vv;
      // Distance at closest approach from the perpendicular part (no cancellation).
      let wq = u0 + ts * v;
      let soft = select(1.0, vt_glow_soft(m, (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw), kind == VT_PRIM_CLUSTER);
      let qq = dot(wq, wq) * soft;
      let at = select(ts, max(ts, ray.t0), kind == VT_PRIM_CLOUD);
      if (qq > 30.0 || at < s.t0 || at >= s.t1) { continue; }
      let s_big = 1.0 / sqrt(min(dot(m[0], m[0]), min(dot(m[1], m[1]), dot(m[2], m[2]))));
      let fp = (ray.fp0 + ray.fp_rate * max(at, 0.0)) * lw;
      var mean = q.params.x * length(dl) * exp(-0.5 * qq) / sqrt(vv);
      var detail = 1.0;
      if (kind == VT_PRIM_CLOUD) {
        mean *= vt_cloud_ahead((ray.t0 - ts) * sqrt(vv));
        if (mean < VT_CLOUD_LEAST) { continue; }
        let fine = max(fp, 0.02 * s_big);
        let coarse = max(fine, min(2.0 * s_big, q.params.y));
        detail = vt_cloud_detail(vt_dir_to_local(sys, ray.o) + at * dl, dl / sqrt(vv), q.centre.z, vec2f(fine, coarse), mean, q.params.w);
      }
      let col = mean * detail;
      if ((*hits).n >= 16u) {   // as in vt_prims_march
        if (kind == VT_PRIM_CLUSTER) {
          var worst = 16u;
          for (var h = 0u; h < 16u; h++) {
            if ((*hits).hit[h].kind == VT_PRIM_CLUSTER && (worst == 16u || vt_hit_ord[h] > vt_hit_ord[min(worst, 15u)])) { worst = h; }
          }
          if (worst == 16u || ord >= vt_hit_ord[worst]) { continue; }
          for (var h = worst; h + 1u < 16u; h++) { (*hits).hit[h] = (*hits).hit[h + 1u]; vt_hit_ord[h] = vt_hit_ord[h + 1u]; }
          (*hits).n = 15u;
        } else {
          var near = 16u;
          for (var h = 0u; h < 16u; h++) {
            if ((*hits).hit[h].kind == kind && (near == 16u || abs((*hits).hit[h].t - at) < abs((*hits).hit[min(near, 15u)].t - at))) { near = h; }
          }
          if (near == 16u) { continue; }
          let had = (*hits).hit[near];
          (*hits).hit[near] = VtPrimHit(mix(had.t, at, col / max(had.tau_v + col, 1e-30)), had.tau_v + col, had.j_rec, kind, had.prim);
          continue;
        }
      }
      var j = (*hits).n;
      while (j > 0u) {
        if (!((*hits).hit[j - 1u].t > at)) { break; }
        (*hits).hit[j] = (*hits).hit[j - 1u];
        vt_hit_ord[j] = vt_hit_ord[j - 1u];
        j -= 1u;
      }
      (*hits).hit[j] = VtPrimHit(at, select(0.0, col, kind == VT_PRIM_CLOUD),
        select(0.0, col * soft * lw * lw, kind == VT_PRIM_CLUSTER), kind, pr.x + i);
      vt_hit_ord[j] = ord;
      (*hits).n += 1u;
    }
  }
  return (*hits).n;
}
