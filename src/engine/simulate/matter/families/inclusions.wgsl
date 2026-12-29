// source: a paraboloidal grain cap. Relief vanishes as its projected area falls below one pixel.
fn grainSlope(at: Flat, sizeM: f32, slope: f32, fp: f32, seed: u32) -> vec3f {
  let seen = grainVisible(sizeM, fp);
  if (seen <= 0.0 || slope <= 0.0) { return vec3f(0); }
  let grain = cells2(at.q / sizeM, seed);
  heightM -= 0.5 * sizeM * seen * slope * dot(grain.to.xy, grain.to.xy);
  return seen * slope * (at.u * grain.to.x + at.v * grain.to.y);
}

fn inclusions(r: MaterialRow, p: vec3f, fp: f32, base: Matter, porous: f32) -> Matter {
  if (r.layers == 0u) { return base; }
  let fabric = rockFabric(r);
  var m = base;
  if (fabric.bandM > 0.0) {
    // source: parallel segregation of the fourth phase, with volume fixed by its mineral share
    let pitchM = fabric.bandM;
    let fold = wave3(p / (4.0 * pitchM), r.seed + 39u);
    let phase = p.z / pitchM + fold.w;
    let widthM = pixelSpanM(vec3f(0,0,1) + 0.25 * fold.xyz, fp);
    let band = line_of(abs(fract(phase) - 0.5) * pitchM, pitchM * r.share.w, widthM);
    let light = one_of(r.share, 3u, 0.0, 0.0);
    let pale = select(m.share, light, m.share.w > 0.0);
    let sorted = mix(pale, slot(r, 3u), band);
    m.share = mix(m.share, sorted, shows(pitchM, widthM));
  }
  if (fabric.grainM > 0.0) {
    let seen = grainVisible(fabric.grainM, fp);
    if (seen > 0.0) {
      let grain = cells3(p / fabric.grainM, r.seed + 40u);
      m.share = mix(m.share, one_of(r.share, 4u, mr(grain.id, 0), 1.0), seen);
      let slope = upright(grain.to) * seen * r.rough;
      m.n = bend(m.n, slope);
      heightM -= 0.5 * dot(grain.to, grain.to) * seen * r.rough * fabric.grainM;
    }
  }
  let sizeM = max(fabric.poreM, fabric.shellM);
  if (sizeM > 0.0) {
    // source: a spherical cavity per cell, volume 4 pi r cubed / 3. A shell cuts a thin arc through the same sphere.
    let f = shows(sizeM, fp);
    var shadow = fabric.voidShare;
    if (f > 0.0) {
      let cell = cells3(p / sizeM, r.seed + 41u);
      let radius = pow(0.75 * fabric.voidShare / 3.14159265, 1.0 / 3.0);
      let distance = length(cell.to);
      let inward = upright(cell.to) / max(distance, 1e-6);
      if (fabric.shellM > 0.0) {
        // source: design prior, fragment thickness from one thirtieth to one tenth of the shell
        let thickM = sizeM * (1.0 + 2.0 * mr(cell.id, 3)) / 30.0;
        let shellM = sizeM * (0.2 + 0.2 * mr(cell.id, 1));
        let d = distance * sizeM - shellM;
        let arc = line_of(abs(d), thickM, fp) * smoothstep(-0.1, 0.1, cell.to.x) * f;
        m.share = mix(m.share, slot(r, 0u), arc);
        m.n = bend(m.n, sign(d) * inward * arc * shows(thickM, fp));
        heightM += arc * max(0.0, 0.5 * thickM - abs(d));
      } else {
        let pit = past_line((radius - distance) * sizeM, fp);
        m.n = bend(m.n, -inward * pit * f * porous);
        heightM -= max(0.0, radius - distance) * sizeM * f * porous;
        shadow = mix(shadow, pit, f);
      }
    }
    // source: a 45 degree rim blocks half the projected sky
    m.open *= 1.0 - 0.5 * shadow * porous;
  }
  return m;
}
