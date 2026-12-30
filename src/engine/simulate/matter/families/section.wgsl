struct Fabric {
  cleavage: f32, grainM: f32, poreM: f32, voidShare: f32,
  shellM: f32, bandM: f32, rind: u32, filmGrainM: f32,
}

fn rockFabric(r: MaterialRow) -> Fabric {
  let words = matter_table[r.layers + LAYER_COUNT - 2u];
  let split = unpack2x16float(words.x);
  let holes = unpack2x16float(words.y);
  let deposits = unpack2x16float(words.z);
  return Fabric(split.x, split.y, holes.x, holes.y, deposits.x, deposits.y, wide_row(words.w & 65535u), unpack2x16float(words.w).y);
}

struct Breakage { id: u32, cleavage: f32, fresh: f32 }

// source: design prior, fresh breaks interrupt rounding according to joint roughness. The cut is seeded from the parent grain and bed dimensions.
fn breakage(parent: u32, id: u32) -> Breakage {
  if (parent == NO_ROW) { return Breakage(id, 0.0, 0.0); }
  let rock = unpack_material(parent);
  let fabric = rockFabric(rock);
  let joint = mh(bitcast<i32>(rock.piece.x), bitcast<i32>(rock.piece.y), bitcast<i32>(fabric.poreM), id);
  return Breakage(joint, fabric.cleavage, rock.rough * mr(joint, 27));
}

fn parentRock(r: MaterialRow, fraction: vec4f) -> u32 {
  if (r.layers == 0u) { return NO_ROW; }
  let parents = matter_table[r.layers + LAYER_COUNT - 1u];
  for (var i = 0u; i < 4u; i++) {
    if (fraction[i] > 0.5) { return parents[i]; }
  }
  return NO_ROW;
}

struct Section {
  row: u32, id: u32, part: f32, mineral: vec4f, offsetM: vec3f, sizeM: f32, wear: f32, radial: f32,
}

// source: transform the three dimensional cut and its differentials into the frame of the fragment. Fissile fragments settle along bedding.
fn throughRock(piece: Section, base: Matter, basis: Flat, n: vec3f, fp: f32, c: Cause) -> Matter {
  if (piece.part <= 0.0 || piece.row == NO_ROW) { return base; }
  var rock = unpack_material(piece.row);
  rock.seed = piece.id;
  let fabric = rockFabric(rock);
  let azimuth = 6.2831853 * mr(piece.id, 0);
  let lean = (1.0 - fabric.cleavage) * (2.0 * mr(piece.id, 14) - 1.0);
  let axis = cos(azimuth) * basis.u + sin(azimuth) * basis.v;
  let normal = normalize(n + axis * lean);
  let strike = normalize(cross(normal, axis));
  let dip = cross(strike, normal);
  let toWorld = mat3x3f(dip, strike, normal);
  let toRock = mat3x3f(vec3f(dip.x, strike.x, normal.x), vec3f(dip.y, strike.y, normal.y), vec3f(dip.z, strike.z, normal.z));
  let origin = vec3f(mr(piece.id, 15), mr(piece.id, 16), mr(piece.id, 17)) - 0.5;
  let p = toRock * piece.offsetM + origin * max(rock.piece.y, rock.piece.x);
  let up = toRock * base.n;
  let across = pixelAcrossM;
  let down = pixelDownM;
  pixelAcrossM = toRock * across;
  pixelDownM = toRock * down;
  let previousM = heightM;
  heightM = 0.0;
  let savedOptics = surfaceOptics;
  var exposed: Matter;
  if (rock.family == BEDDED_ROCK) {
    rock.own[5] = min(0.18 * piece.sizeM, rock.own[5]);
    rock.own[7] = min(piece.sizeM, rock.own[7]);
    exposed = mat_layered(rock, p, up, fp, c);
  } else {
    rock.own[4] = min(piece.sizeM, rock.own[4]);
    exposed = mat_crystal(rock, p, up, fp, c);
  }
  exposed = surfaceMaterial(rock, p, up, fp, exposed);
  if (fabric.rind != NO_ROW) {
    exposed = conchoid(piece, toRock * piece.offsetM, rock, fabric.rind, fp, exposed);
  }
  pixelAcrossM = across;
  pixelDownM = down;
  let crystalGlint = surfaceOptics.glint;
  let crystalGlintN = toWorld * surfaceOptics.glintN;
  let crystalGlintRough = surfaceOptics.glintRough;
  surfaceOptics = savedOptics;
  if (crystalGlint > 0.0) {
    surfaceOptics.glint = crystalGlint * piece.part;
    surfaceOptics.glintN = normalize(crystalGlintN);
    surfaceOptics.glintRough = crystalGlintRough;
  }
  // source: relative relief is bounded by the fragment size. Abrasion lowers exposed asperities, preserving occluded cavities.
  let rangeM = piece.sizeM * 0.5;
  let karst = select(0.0, 1.0, rock.family == BEDDED_ROCK && fabric.shellM > 0.0);
  let effectiveWear = piece.wear * mix(1.0, 0.35, karst);
  let relief = min(1.0, rangeM / max(rock.relief, 1e-6)) * (1.0 - effectiveWear * exposed.open);
  heightM = previousM;
  exposed.n = normalize(mix(base.n, toWorld * exposed.n, relief));
  if (!heightOnly) {
    // source: intra-stone mineralogical colour drift and iron weathering rind across each stone
    let driftM = max(0.38 * piece.sizeM, 0.005);
    let drift = wave3(p / driftM, piece.id + 59u);
    let rimWear = smoothstep(0.6, 1.0, piece.radial);
    exposed.shade *= clamp(1.0 + 0.16 * drift.w - 0.08 * rimWear * max(0.0, drift.x), 0.65, 1.35);
    if (karst > 0.5 && piece.radial > 0.62) {
      // source: rough karst dissolution micro-pitting on worn carbonate corners
      let etch = shows(0.002, fp);
      if (etch > 0.0) {
        exposed.n = bend(exposed.n, toWorld * (drift.xyz * (0.28 * rimWear * etch)));
        exposed.rough = mix_rough(exposed.rough, 0.88, 0.45 * rimWear * etch);
      }
    }
    if (rock.family == BEDDED_ROCK && fabric.grainM > 0.0 && piece.radial > 0.65) {
      // source: sedimentary beds step slightly where they intersect the outer rim of a sandstone fragment
      let bedStep = sin(6.2831853 * (p.z / max(rock.own[2], 0.004)));
      exposed.n = bend(exposed.n, toWorld * vec3f(0.0, 0.0, 0.24 * bedStep * rimWear));
    }
  }
  let polished = rock.rough * (1.0 - 0.55 * effectiveWear);
  exposed.rough = min(exposed.rough, mix_rough(polished, exposed.rough, relief));
  if (piece.wear > 0.0 && !heightOnly) {
    // source: abrasion by the next two smaller clast classes. Design prior for the ratio of scratch width to stroke from metal specimens.
    let pitchM = piece.sizeM * 0.25;
    let marks = scratchCuts(basis, fp, piece.id, pitchM, pitchM * 0.04, rock.rough, piece.wear);
    exposed.n = bend(exposed.n, marks.xyz);
    exposed.rough = lose(exposed.rough, marks.w);
  }
  exposed.open *= base.open;
  exposed.shade *= base.shade;
  exposed.film = base.film;
  exposed.film_um = base.film_um;
  // source: remove the selected piece from the unresolved mixture before integrating its section
  var rest = base;
  rest.share = max(vec4f(0.0), base.share - piece.mineral * piece.part) / max(1.0 - piece.part, 1e-6);
  return matter_over(rest, exposed, piece.part);
}
