// Display experiment only. A radial cutoff in the first system's physical
// units becomes an axial distance separately for each perspective ray.
fn foreground_distance() -> f32 {
  let kpc = vt_systems[0].aabb_hi.w * vt_local_per_world(0u);
  return FOREGROUND_KPC / max(kpc, 1e-8);
}

// Join disjoint Beer integrals. Back holds unattenuated-by-front radiance
// and the first optical-depth moment measured from the camera. Represent
// its crossings by a uniform slab of the same mass and mean depth.
fn append_guide(front: Ray11, back: Column, split: f32) -> Ray11 {
  let tau = front.t.x;
  let k = obs.k_ext_flags.xyz;
  if (min(k.x, min(k.y, k.z)) * tau > 7.) { return front; }
  let light = front.t.yzw + exp(-k * tau) * back.lo.yzw;
  let add = back.lo.x;
  if (add <= 0.) { return Ray11(front.a, front.b, vec4f(tau, light)); }

  let sum = tau + add;
  let far = max(split, 2. * (back.z.x / add - obs.screen_cfg.z) - split);
  var old = array<f32,8>(front.a.x, front.a.y, front.a.z, front.a.w,
                         front.b.x, front.b.y, front.b.z, front.b.w);
  var knots: array<f32,8>;
  for (var j = 0u; j < 8u; j++) {
    let goal = sum * (f32(j) / 7.);
    if (goal <= tau && tau > 0.) {
      let u = clamp(goal * 7. / tau, 0., 7.);
      let i = min(6u, u32(u));
      knots[j] = mix(old[i], old[i + 1u], u - f32(i));
    } else {
      knots[j] = mix(split, far, clamp((goal - tau) / add, 0., 1.));
    }
  }
  return Ray11(vec4f(knots[0], knots[1], knots[2], knots[3]),
               vec4f(knots[4], knots[5], knots[6], knots[7]), vec4f(sum, light));
}
