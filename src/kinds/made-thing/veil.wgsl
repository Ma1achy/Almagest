// The thin stuff that fills a maker's place: haze in a city that turns in space, or the sea round a base (src/makers/made/core, trace.rs `Murk`), line by line. It lies between the eye and what
// the makers built, and only there. Along the way four looks, placed as its thickness wants them: what each suns' light, the nearest lamps and the day from above send on to the eye.
fn veil_v(o: u32) -> vec3f { return vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])); }
fn veil_ahead(g: f32, c: f32) -> f32 { return (1.0 - g * g) / (12.5663706 * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }
// light: of the thing there; p: m from the eye on the view's axes; far: m.
fn made_thing_veil(it: Head, m: Matter, light: vec3f, p: vec3f, d: vec3f, far: f32) -> vec3f {
  let scat = veil_v(it.row + VEIL_SCATTER);
  if (all(scat <= vec3f(0.0))) { return light; }
  let take = scat + veil_v(it.row + VEIL_LOSS);
  let day = veil_v(it.row + VEIL_DAY);
  let fade = veil_v(it.row + VEIL_FADE);
  let axis = veil_v(it.row + VEIL_UP);
  let up = it.x * axis.x + it.y * axis.y + it.z * axis.z;
  let eye = -dot(it.at, up);                                // of the eye, m over the scene's zero along `up`
  let top = bitcast<f32>(pool[it.row + VEIL_TOP]);
  let g = bitcast<f32>(pool[it.row + VEIL_G]);
  let sea = pool[it.row + VEIL_SEA] == 1u;
  let rise = dot(d, up);
  var there = light;
  if (sea) {
    // Under water the day comes down from everywhere, dimmer the deeper; no sun is seen.
    var n = normalize(it.x * m.n.x + it.y * m.n.y + it.z * m.n.z);
    if (dot(n, d) > 0.0) { n = -n; }
    there += matter_skin(m).sent * day * exp(-fade * max(top - eye - dot(p, up), 0.0)) * ((0.55 + 0.45 * dot(n, up)) * 0.5 / 3.14159265);
  }
  var end = min(far, bitcast<f32>(pool[it.row + VEIL_REACH]));
  let mouth = select(1e30, max((top - eye) / rise, 0.0), rise > 1e-6);
  let out_ = mouth < end;
  end = min(end, mouth);
  let mean = dot(take, vec3f(0.2126, 0.7152, 0.0722));
  let whole = 1.0 - exp(-mean * end);
  let b = balls[it.body];
  let b_up = normalize(p / 1000.0 - b.dir * b.dist);
  var sent = vec3f(0.0);
  for (var i = 0u; i < 4u; i++) {
    let t = -log(1.0 - (f32(i) + 0.5) / 4.0 * whole) / mean;
    let q = d * t;
    var l = day * exp(-fade * max(top - eye - t * rise, 0.0)) * (0.0795775 * (1.0 + 0.9 * rise));
    if (!sea) {
      for (var k = 0u; k < min(view.sources, 4u); k++) {
        let s = light_at(BodyPoint(it.body, b_up, -1.0, 0.0), k);
        if (all(s.light <= vec3f(0.0))) { continue; }
        l += s.light * view_share(q, s.dir, k) * veil_ahead(g, dot(d, s.dir));
      }
    }
    for (var j = 0u; j < min(lamp_count(), 12u); j++) { let s = lamp_at(j, q); l += s.light * veil_ahead(g, dot(d, s.way)); }
    sent += exp(-take * t) * scat * l * whole / (mean * exp(-mean * t) * 4.0);
  }
  if (out_) { return sent + exp(-take * end) * day * (0.35 / 3.14159265) * smoothstep(0.60, 0.75, rise); }
  return sent + there * exp(-take * end);
}
