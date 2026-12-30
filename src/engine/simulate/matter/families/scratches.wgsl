var<private> scratchBright: f32;
fn scratchCuts(at: Flat, fp: f32, seed: u32, pitchM: f32, widthM: f32, steep: f32, used: f32) -> vec4f {
  scratchBright = 0.0;
  var s = pitchM;
  var g = vec3f(0.0);
  var lost = 0.0;
  for (var i = 0u; i < 2u; i++) {
    let wide = min(widthM, 0.1 * s);
    let f = shows(s, fp);
    let part = 0.75 * wide / s * used;
    if (f > 0.0 && steep > 0.0) {
      let k = cells2(at.q / s + f32(i) * 3.3, seed + 11u + i);
      let a = 6.2831853 * mr(k.id, 0);
      let t = vec2f(cos(a), sin(a));
      let d = dot(k.to.xy, vec2f(-t.y, t.x));
      let acrossM = pixelSpanM(at.v * t.x - at.u * t.y, fp);
      let there = select(0.0, 1.0, mr(k.id, 1) < used) * line_of(abs(d) * s, wide, acrossM) * (1.0 - smoothstep(0.3, 0.45, abs(dot(k.to.xy, t))));
      let e = vec2f(-t.y, t.x) * (steep * (2.0 * mr(k.id, 2) - 1.0) * there * f);
      // source: symmetric V cut, mean depth half the peak across its width
      let halfM = 0.5 * wide;
      let resolvedWide = shows(wide, acrossM);
      let profileM = mix(0.5 * halfM, max(halfM - abs(d) * s, 0.0), resolvedWide);
      heightM -= profileM * length(e);
      let slope = -sign(d) * length(e) * resolvedWide;
      g += (at.v * t.x - at.u * t.y) * slope;
      scratchBright = max(scratchBright, there * f * resolvedWide);
    }
    lost += (1.0 - shows(wide, fp) * f) * part * 0.333 * steep * steep;
    s *= 0.37;
  }
  return vec4f(g, lost);
}
