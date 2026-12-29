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

fn cleavageOf(parent: u32) -> f32 {
  if (parent == NO_ROW) { return 0.0; }
  return rockFabric(unpack_material(parent)).cleavage;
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
  row: u32, id: u32, part: f32, mineral: vec4f, offsetM: vec3f, sizeM: f32, wear: f32,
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
  var exposed: Matter;
  if (rock.family == BEDDED_ROCK) {
    rock.own[7] = min(piece.sizeM, rock.own[7]);
    exposed = mat_layered(rock, p, up, fp, c);
  } else {
    rock.own[4] = min(piece.sizeM, rock.own[4]);
    exposed = mat_crystal(rock, p, up, fp, c);
  }
  exposed = surfaceMaterial(rock, p, up, fp, exposed);
  if (fabric.rind != NO_ROW) {
    // source: an incomplete outer cortex survives in depressions after abrasion
    let scaleM = piece.sizeM * 0.25;
    let rind = patches_of(p, scaleM, rock.own[6] * mr(piece.id, 13) * (1.0 - piece.wear), 0.03, fp, piece.id + 37u);
    exposed.sub.w = fabric.rind;
    exposed.share = mix(exposed.share, vec4f(0,0,0,1), rind.w);
    exposed.n = bend(exposed.n, rind.xyz);
    heightM += 0.03 * scaleM * rind.w;
  }
  pixelAcrossM = across;
  pixelDownM = down;
  // source: relative relief is bounded by the fragment size. Abrasion lowers exposed asperities, preserving occluded cavities.
  let rangeM = piece.sizeM * 0.5;
  let relief = min(1.0, rangeM / max(rock.relief, 1e-6)) * (1.0 - piece.wear * exposed.open);
  heightM = previousM + piece.part * relief * heightM;
  exposed.n = normalize(mix(base.n, toWorld * exposed.n, relief));
  exposed.rough = mix_rough(rock.rough * (1.0 - piece.wear), exposed.rough, relief);
  if (piece.wear > 0.0) {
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
