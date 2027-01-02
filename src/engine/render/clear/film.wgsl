fn clr_amplitude(a: vec2f, b: vec2f) -> vec2f {
  return a.x * b + a.y * vec2f(-b.y, b.x);
}

struct ClrFilm {
  reflected: vec3f,
  passed: vec3f,
}

// source: Born & Wolf §1.6, Airy amplitudes in optical admittances, normal power from the Poynting flux.
fn clr_polarized(a: f32, b: vec2f, c: vec2f, turn: vec2f) -> vec2f {
  let ab = vec2f(a, 0.0) - b;
  let bc = b - c;
  let sumA = vec2f(a, 0.0) + b;
  let sumC = b + c;
  let once = clr_amplitude(turn, bc);
  let twice = clr_amplitude(turn, once);
  let denominator = clr_amplitude(sumA, sumC) + clr_amplitude(ab, twice);
  let reflected = clr_amplitude(ab, sumC) + clr_amplitude(sumA, twice);
  let passed = 4.0 * a * (clr_amplitude(turn, b));
  return vec2f(dot(reflected, reflected), dot(passed, passed) * c.x / a) / dot(denominator, denominator);
}

// source: Macleod, Thin-Film Optical Filters, single absorbing layer and incoherent slab. Extinction k = alpha lambda / (4 pi).
fn clr_film_power(cosI: f32, nInc: f32, nSub: f32, fN: f32, fK: f32, fUm: f32, fAbs: vec3f, wls: vec3f, slab: bool, attenuation: vec3f) -> ClrFilm {
  let sine2 = nInc * nInc * max(0.0, 1.0 - cosI * cosI);
  if (cosI <= 0.0) { return ClrFilm(vec3f(1.0), vec3f(0.0)); }
  let incident = nInc * cosI;
  let normal2Sub = nSub * nSub - sine2;
  let substrate = sqrt(max(vec2f(0.0), vec2f(normal2Sub, -normal2Sub)));
  let returns = slab && normal2Sub > 0.0;
  let start = bitcast<u32>(prim_data[4].z);
  var result: ClrFilm;
  for (var band = 0u; band < 3u; band++) {
    let row = prim_data[start + band];
    let count = u32(row.y);
    var energy = vec2f(0.0);
    for (var sample = 0u; sample < count; sample++) {
      let channel = prim_data[start + u32(row.x) + sample];
      let wavelengthUm = select(channel.x, wls[band], count == 1u);
      let loss = fK + fAbs[band] * wavelengthUm * 1e-6 / (4.0 * CLR_PI);
      let index2 = vec2f(fN * fN - loss * loss, 2.0 * fN * loss);
      let normal2 = index2 - vec2f(sine2, 0.0);
      let real = sqrt(max(0.0, 0.5 * (length(normal2) + normal2.x)));
      let imaginary = select(sqrt(max(0.0, -normal2.x)), normal2.y / max(real * 2.0, 1e-30), real > 0.0);
      let normal = vec2f(real, imaginary);
      let angle = 2.0 * CLR_PI * fUm / wavelengthUm;
      let turn = exp(-angle * imaginary) * vec2f(cos(angle * real), sin(angle * real));
      for (var pol = 0u; pol < 2u; pol++) {
        let a = select(incident, incident / (nInc * nInc), pol == 1u);
        let load = select(substrate, substrate / (nSub * nSub), pol == 1u);
        let c = load.x;
        let reciprocal = vec2f(index2.x, -index2.y) / dot(index2, index2);
        let b = select(normal, clr_amplitude(reciprocal, normal), pol == 1u);
        let bare = (a - c) / (a + c);
        var front = vec2f(bare * bare, 1.0 - bare * bare);
        var back = front;
        if (fUm > 0.0) {
          if (dot(b,b) == 0.0) {
            let phase = a * c * angle * select(1.0, fN * fN, pol == 1u);
            front.y = 4.0 * a * c / ((a + c) * (a + c) + phase * phase);
            front.x = 1.0 - front.y;
            back = front;
          } else {
            front = clr_polarized(a, b, load, turn);
            if (returns) { back = clr_polarized(c, b, vec2f(a, 0.0), turn); }
          }
        }
        if (returns) {
          let tau = attenuation[band];
          let returning = tau * tau * bare * bare;
          let internal = front.y / (1.0 - back.x * returning);
          front = vec2f(front.x + internal * returning * back.y, internal * tau * (1.0 - bare * bare));
        }
        energy += 0.5 * channel.y * front;
      }
    }
    result.reflected[band] = energy.x;
    result.passed[band] = energy.y;
  }
  return result;
}

fn clr_thin_film_r(cosI: f32, nInc: f32, nSub: f32, fN: f32, fK: f32, fUm: f32, fAbs: vec3f, wls: vec3f) -> vec3f {
  return clr_film_power(cosI, nInc, nSub, fN, fK, fUm, fAbs, wls, false, vec3f(1.0)).reflected;
}
