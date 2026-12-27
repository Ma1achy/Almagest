// Rocks and stones of a place made by hand. MAKER_COLOURS and the words (`bodies`, `meshes`) come from index.ts. Colours are kept as square roots.
fn ground_pieces_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let one = ground_pieces_piece_read(piece);
  let shape = one.shape & 0x7fffu;
  let over = vec3f(1.0, select(1.0, -1.0, (one.shape & 0x8000u) != 0u), 1.0);
  let own = f32((one.shape >> 16u) & 255u) / 255.0;
  let middle = it.at + it.x * one.at.x + it.y * one.at.y + it.z * one.at.z;
  let size = one.size * arrived(it, middle, one.size, ground_pieces_read(it.row).reach, own);
  var p: vec3f;
  var n: vec3f;
  var c: vec4f;
  if (it.level == 0u) {
    // Its flat faces, as rough as they come with the piece, until a finer body is made.
    var far = array<u32, 11>(one.far0, one.far1, one.far2, one.far3, one.far4, one.far5, one.far6, one.far7, one.far8, one.far9, one.far10);
    var q: array<vec3f, 3>;
    let first = v - v % 3u;
    for (var k = 0u; k < 3u; k++) {
      let at = ROUGH_AT[first + k];
      q[k] = normalize(ball_corner(first + k, 2u) * one.half) * (f32((far[at >> 2u] >> (8u * (at & 3u))) & 255u) / 255.0 * ROUGH_FAR);
    }
    p = q[v % 3u] * 1.04;
    n = cross(q[1] - q[0], q[2] - q[0]);
    n = normalize(n * select(-1.0, 1.0, dot(n, q[0]) > 0.0));
    c = unpack4x8unorm(one.sent);
  } else {
    let most = pool[it.made];
    let count = pool[it.made + 1u];
    var o = it.made + 2u + (shape * count + v) * 5u;
    if (most > 0u) { o = it.made + 2u + count * most + pool[it.made + 2u + shape * most + v] * 5u; }
    p = vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u]));
    n = unfolded(unpack2x16snorm(pool[o + 3u]));
    c = unpack4x8unorm(pool[o + 4u]);
  }
  return Vertex(one.at + turned(p * over * size, one.turn), turned(n * over, one.turn), c.rg, (piece - it.pieces) / PIECE_WORDS, c.b, own);
}

fn ground_pieces_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let all = ground_pieces_read(it.row);
  maker_airless = all.airless > 0.5;
  let one = ground_pieces_piece_read(it.pieces + h.part * PIECE_WORDS);
  let n = normalize(h.n);
  // On the piece itself, so that its pattern lies still whatever carries it.
  let p = turned(h.p - one.at, vec4f(-one.turn.xyz, one.turn.w));
  let tone = 2.0 * h.own - 1.0;
  var c = vec3f(h.uv, h.edge);
  c *= c;
  // Dust on level faces, and the piece's own shade: the last lines of paint.rs, rock.
  let lies = clamp(all.dust.w * 1.3 * smoothstep(0.35, 0.95, dot(n, it.up) + 0.25 * wave3(p * 7.0, one.shape).w), 0.0, 1.0) * 0.95;
  c = mix(c, all.dust.rgb, lies) * (1.0 + 0.13 * tone) * vec3f(1.0 + 0.035 * tone, 1.0, 1.0 - 0.05 * tone);
  // What stands in a river is wet to a hand over its water (cloud/rivers-lakes, draw.rs, path); the engine darkens wet ground by the same law. Its sheen is 0.3 wide there.
  // One that rain has wetted has its share of the wet in place of that height (index.ts, WETTED).
  let damp = select(0.95 * (1.0 - smoothstep(0.02, 0.16, one.over + dot(h.p - one.at, it.up) - 0.05 * wave3(h.p * 3.0, 55u).w)), -one.over / 1e5, one.over < -1000.0);
  let all_three = c.r + c.g + c.b;
  let most = max(all_three, 1.0);
  // Relief finer than the triangles, as draw.rs, dress, lays it on; dust fills it.
  let g = bumps(p, 0.05 * (1.0 - lies), 0.04 * one.size, fp, one.shape & 0x7fffu);
  let back = turned(g.xyz, one.turn);
  return Matter(MAKER_COLOURS, vec4f(c, max(1.0 - all_three, 0.0)) / most, bend(n, back), min(sqrt(0.09 + g.w) / (1.0 - 0.7 * damp), 1.0), 0.0, most, 1.0, damp, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
}
