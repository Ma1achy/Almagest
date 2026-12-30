// source: two neighbouring sieve classes. Coarse grains sit proud of the smaller grains that pack the spaces between.
fn grainSlope(at: Flat, sizeM: f32, slope: f32, fp: f32, seed: u32, grade: f32) -> vec4f {
  let seen = grainVisible(sizeM, fp);
  if (seen <= 0.0 || slope <= 0.0) { return vec4f(0); }
  let grain = cells2(at.q / sizeM, seed);
  let coarse = mr(grain.id, 1) < 0.5 * (1.0 + grade);
  var sample = grain;
  if (!coarse && sizeM > 2.0 * fp) { sample = cells2(at.q * (2.0 / sizeM), seed + 1u); }
  let offset = sample.to.xy;
  let pitchM = select(0.5 * sizeM, sizeM, coarse);
  let strength = grainVisible(pitchM, fp) * slope * pitchM / length(vec2f(pitchM, fp));
  heightM -= 0.5 * pitchM * strength * dot(offset, offset);
  let id = sample.id;
  return vec4f(strength * (at.u * offset.x + at.v * offset.y), mr(id, 0));
}

fn inclusions(r: MaterialRow, p: vec3f, fp: f32, base: Matter, porous: f32) -> Matter {
  if (r.layers == 0u) { return base; }
  let fabric = rockFabric(r);
  var m = base;
  let drawn = r.own[9] > 1.0 && fabric.poreM > 0.0;
  if (drawn && !heightOnly) {
    // source: a prismatic lath in a volume given by its modal fraction. Uniform azimuth and cosine of inclination give isotropic axes.
    let longM = r.piece.x;
    let shortM = longM / r.own[9];
    let pitchM = pow(longM * shortM * shortM / max(1e-6, r.share.y), 1.0 / 3.0);
    let seen = grainVisible(longM, fp);
    var fraction = r.share.y;
    if (seen > 0.0) {
      let cell = cells3(p / pitchM, r.seed + 42u);
      let angle = 6.2831853 * mr(cell.id, 0);
      let axis = vec2f(cos(angle), sin(angle));
      let tilt = 2.0 * mr(cell.id, 1) - 1.0;
      let along = vec3f(axis * sqrt(1.0 - tilt * tilt), tilt);
      let across = vec3f(-axis.y, axis.x, 0);
      let through = cross(along, across);
      let distanceM = upright(cell.to) * pitchM;
      let end = line_of(abs(dot(distanceM, along)), longM, pixelSpanM(along, fp));
      let side = line_of(abs(dot(distanceM, across)), shortM, pixelSpanM(across, fp));
      let bar = end * side * line_of(abs(dot(distanceM, through)), shortM, pixelSpanM(through, fp));
      fraction = mix(fraction, bar, seen);
    }
    m.share = mix(slot(r, 0u), slot(r, 1u), fraction);
  }
  if (fabric.grainM > 0.0 && r.family == BEDDED_ROCK) {
    let seen = grainVisible(fabric.grainM, fp);
    if (seen > 0.0) {
      let grain = cells3(p / fabric.grainM, r.seed + 40u);
      // source: cement occupies the remainder of the surface over each embedded grain. Follow the composition of its bed.
      let exposed = seen * r.own[8];
      m.share = mix(m.share, one_of(m.share, 4u, mr(grain.id, 0), 1.0), exposed);
      let slope = upright(grain.to) * exposed * r.rough;
      m.n = bend(m.n, slope);
      heightM -= 0.5 * dot(grain.to, grain.to) * exposed * r.rough * fabric.grainM;
    }
  }
  let sizeM = max(fabric.poreM, fabric.shellM);
  if (sizeM > 0.0) {
    // source: a spherical cavity per cell, volume 4 pi r cubed / 3. A shell cuts a thin arc through the same sphere.
    let f = shows(sizeM, fp);
    let filled = select(0.0, r.share.w, drawn);
    var fill = filled;
    var shadow = fabric.voidShare - filled;
    if (f > 0.0) {
      // source: volume preserving strain of vesicles along the flow.
      var strain = vec3f(1.0);
      if (drawn) {
        let stretch = exp2(0.5 * wave3(p / (4.0 * sizeM), r.seed + 47u).w);
        strain = vec3f(stretch, 1.0 / stretch, 1.0);
      }
      let cell = cells3(p / sizeM, r.seed + 41u);
      let radius = pow(0.75 * fabric.voidShare / 3.14159265, 1.0 / 3.0);
      let offset = upright(cell.to) * strain;
      let distance = length(offset);
      let inward = strain * offset / max(distance, 1e-6);
      if (fabric.shellM > 0.0) {
        // source: design prior, diverse limestone bioclasts (ribbed valves, crinoid ossicles, coral patches, calcite veinlets)
        let thickM = sizeM * (1.0 + 2.0 * mr(cell.id, 3)) / 30.0;
        let shellM = sizeM * (0.2 + 0.2 * mr(cell.id, 1));
        let d = distance * sizeM - shellM;
        var fragment = smoothstep(-0.1, 0.1, cell.to.x);
        var mark = 0.0;
        var bumpN = vec3f(0.0);
        if (r.family == LOOSE_BED) {
          // source: the loose shell supply follows the fraction of broken fines. Fracture removes a sector of a randomly oriented valve.
          let angle = 6.2831853 * mr(cell.id, 4);
          let axis = vec2f(cos(angle), sin(angle));
          let cutM = shellM * mr(cell.id, 5);
          fragment = past_line(sizeM * dot(offset.xy, axis) - cutM, fp) * select(0.0, 1.0, mr(cell.id, 6) < r.own[7]);
          mark = porous * line_of(abs(d), thickM, fp) * fragment * f;
          bumpN = sign(d) * inward * mark * shows(thickM, fp);
          heightM += mark * max(0.0, 0.5 * thickM - abs(d));
        } else {
          let kind = mr(cell.id, 7);
          let angle = 6.2831853 * mr(cell.id, 4);
          let ax = vec2f(cos(angle), sin(angle));
          let bx = vec2f(-ax.y, ax.x);
          let uLoc = dot(offset.xy, ax) * sizeM;
          let vLoc = dot(offset.xy, bx) * sizeM;
          if (kind < 0.34) {
            let rib = 0.25 * thickM * sin(atan2(vLoc, uLoc) * (7.0 + floor(6.0 * mr(cell.id, 5))));
            let dr = d + rib;
            let span = smoothstep(-0.15, 0.15, uLoc / max(shellM, 1e-5) + 0.2 * mr(cell.id, 6));
            mark = porous * line_of(abs(dr), thickM, fp) * span * f;
            bumpN = sign(dr) * inward * mark * shows(thickM, fp);
            heightM += mark * max(0.0, 0.5 * thickM - abs(dr));
          } else if (kind < 0.64) {
            // source: crinoid ossicle wheel (thin rim with central lumen) or segmented columnal stem
            let colR = 0.24 * shellM;
            let stemCut = abs(offset.z) < 0.16;
            if (stemCut) {
              let seg = abs(fract(uLoc / max(0.45 * colR, 1e-4)) - 0.5) * 0.45 * colR;
              let body = past_line(1.25 * colR - abs(uLoc), fp) * past_line(0.42 * colR - abs(vLoc), fp);
              let groove = 1.0 - 0.55 * line_of(seg, 0.10 * colR, fp);
              mark = porous * body * groove * f;
              bumpN = inward * (body * (1.0 - groove) * 0.7) * f;
            } else {
              let rWheel = length(vec2f(uLoc, vLoc));
              let rim = line_of(abs(rWheel - 0.72 * colR), 0.34 * colR, fp);
              let lumen = past_line(0.28 * colR - rWheel, fp);
              mark = porous * rim * f;
              m.open *= 1.0 - 0.35 * lumen * porous * f;
              bumpN = inward * (rim * 0.35 - lumen * 0.55) * f;
            }
          } else if (kind < 0.84) {
            // source: fenestrate bryozoan / coral colony patch with fine calcite septa
            let patchR = 0.36 * shellM;
            let inPatch = past_line(patchR - length(vec2f(uLoc * 0.85, vLoc * 1.25)), fp);
            let poreGrid = sin(uLoc * 6.2831853 / max(2.2 * thickM, 1e-4)) * sin(vLoc * 6.2831853 / max(2.2 * thickM, 1e-4));
            let septa = smoothstep(0.15, 0.55, poreGrid);
            mark = porous * inPatch * septa * f;
            m.open *= 1.0 - 0.25 * inPatch * (1.0 - septa) * porous * f;
            bumpN = inward * inPatch * (septa - 0.5) * 0.45 * f;
          } else {
            // source: thin sparry calcite veinlet meandering across limestone micrite
            let meander = 0.35 * shellM * sin(uLoc * 5.0 / max(shellM, 1e-4));
            let dv = vLoc - meander;
            let seam = line_of(abs(dv), 0.75 * thickM, fp) * smoothstep(0.65 * sizeM, 0.15 * sizeM, abs(uLoc));
            mark = porous * seam * f;
            bumpN = vec3f(bx * sign(dv), 0.0) * (mark * 0.35);
          }
        }
        m.share = mix(m.share, slot(r, 0u), mark);
        m.n = bend(m.n, bumpN);
      } else {
        var pitRadius = radius;
        var present = 1.0;
        if (drawn) {
          // source: flow-aligned vesicle trains conserving total 3D pore and calcite volume
          let trainWave = wave3(vec3f(p.x / (4.8 * sizeM), p.y / (1.5 * sizeM), p.z / (2.0 * sizeM)), r.seed + 48u).w;
          let inTrain = trainWave > 0.0;
          let stray = mr(cell.id, 6) < 0.12;
          let sizeJitter = 0.85 + 0.30 * mr(cell.id, 5);
          pitRadius *= select(0.75, 1.18, inTrain) * sizeJitter;
          present = select(0.0, 1.0, inTrain || stray);
        }
        let cavity = past_line((pitRadius - distance) * sizeM, fp) * present;
        let sealed = mr(cell.id, 2) * fabric.voidShare < filled;
        fill = mix(fill, select(0.0, cavity, sealed), f);
        let pit = select(cavity, 0.0, sealed);
        m.n = bend(m.n, -inward * pit * f * porous);
        heightM -= max(0.0, pitRadius - distance) * sizeM * f * porous * pit;
        shadow = mix(shadow, pit, f);
      }
    }
    // source: a 45 degree rim blocks half the projected sky
    if (drawn) { m.share = mix(m.share, slot(r, 3u), fill); }
    m.open *= 1.0 - 0.5 * shadow * porous;
  }
  return m;
}
