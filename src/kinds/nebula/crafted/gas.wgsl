// Hand-placed dense gas of H II regions: pillars, trunks, globules, tails and lanes. CPU twin and
// physics: makers/galaxy/physics/nebular/crafted/index.ts (craftDensity). Rows sit in vt_tables, in blocks of
// CRF_BLOCK that belong to the front map's atlas cell (kinds/nebula/crafted/gpu.ts):
//   its head, then the pieces, the capsules and the small bodies (crafted-march.wgsl); what each row holds stands there too
// rows of CRF_BLOCK: written by tools/rows/write.mjs, do not edit
const CRF_BLOCK_ROWS: u32 = 505u;
const CRF_BLOCK_HEAD: u32 = 0u;  // pieces, bodies
const CRF_BLOCK_PIECES: u32 = 1u;  // 72 rows
const CRF_BLOCK_CAPS: u32 = 73u;  // 288 rows
const CRF_BLOCK_BODIES: u32 = 361u;  // 144 rows
// end of the rows of CRF_BLOCK
// rows of CRF_PIECE: written by tools/rows/write.mjs, do not edit
const CRF_PIECE_ROWS: u32 = 3u;
const CRF_PIECE_BALL: u32 = 0u;  // x, y, z, reach
const CRF_PIECE_PLACE: u32 = 1u;  // x, y, z, period
const CRF_PIECE_FORM: u32 = 2u;  // fold, rough, first, count
// end of the rows of CRF_PIECE
// rows of CRF_CAP: written by tools/rows/write.mjs, do not edit
const CRF_CAP_ROWS: u32 = 3u;
const CRF_CAP_A: u32 = 0u;  // x, y, z, radius
const CRF_CAP_B: u32 = 1u;  // x, y, z, radius
const CRF_CAP_GAS: u32 = 2u;  // a, b
// end of the rows of CRF_CAP
// rows of CRF_BODY: written by tools/rows/write.mjs, do not edit
const CRF_BODY_ROWS: u32 = 3u;
const CRF_BODY_PLACE: u32 = 0u;  // x, y, z, size
const CRF_BODY_AXIS: u32 = 1u;  // x, y, z, kind
const CRF_BODY_LOOK: u32 = 2u;  // light, seed, shape, from
// end of the rows of CRF_BODY
const CRF_ROUGH: vec2f = vec2f(0.55, 0.5);
const CRF_FINER: f32 = 5.3;
const CRF_FINE_FOLD: f32 = 0.3;

struct CrfSample { n: f32, radius: f32, gap: f32 }

// Crafted gas at p (pc from the star), averaged over about `width` pc. Bits of `ids`: the pieces to look at.
fn crf_density(at: u32, ids: u32, p: vec3f, width: f32) -> CrfSample {
  var o = CrfSample(0.0, 1.0, 1e9);
  var left = ids;
  while (left != 0u) {
    let k = countTrailingZeros(left);
    left &= left - 1u;
    let row = at + CRF_BLOCK_PIECES + CRF_PIECE_ROWS * k;
    let ball = vt_tables[row];
    let away = length(p - ball.xyz) - ball.w;
    if (away > 0.0) { o.gap = min(o.gap, away + 0.2 * ball.w); continue; }
    let place = vt_tables[row + CRF_PIECE_PLACE];
    let form = vt_tables[row + CRF_PIECE_FORM];
    let u = p / place.w + place.xyz;
    let c0 = CRF_ROUGH.x * form.y;
    let A = vt_stir(u, 0.0);
    var push = form.x * A.xyz;
    var lg = c0 * A.w - 0.5 * c0 * c0;
    // Folds finer than the pixel only blur the edge.
    let fine = 1.0 - smoothstep(0.15, 0.6, width * CRF_FINER * 3.0 / place.w);
    if (fine > 0.0) {
      let B = vt_stir(u * CRF_FINER + vec3f(0.37, 0.11, 0.73), 0.0);
      let c1 = CRF_ROUGH.y * form.y * fine;
      push += form.x * CRF_FINE_FOLD * fine * B.xyz;
      lg += c1 * B.w - 0.5 * c1 * c1;
    }
    let q = p + push;
    let blur = 0.1 * width * width;
    var n = 0.0;
    var rad = 1.0;
    let first = at + CRF_BLOCK_CAPS + CRF_CAP_ROWS * u32(form.z);
    for (var i = 0u; i < u32(form.w); i++) {
      let a = vt_tables[first + CRF_CAP_ROWS * i];
      let b = vt_tables[first + CRF_CAP_ROWS * i + CRF_CAP_B];
      let along = b.xyz - a.xyz;
      let t = clamp(dot(q - a.xyz, along) / max(dot(along, along), 1e-12), 0.0, 1.0);
      let r = mix(a.w, b.w, t);
      let d = distance(q, a.xyz + t * along);
      o.gap = min(o.gap, max(d - 1.6 * r, 0.12 * r));
      let x = d / sqrt(r * r + blur);
      if (x > 2.2) { continue; }
      let nn = vt_tables[first + CRF_CAP_ROWS * i + CRF_CAP_GAS];
      let m = mix(nn.x, nn.y, t) * exp(-1.5 * x * x * x) * r * r / (r * r + blur);
      if (m > n) { n = m; rad = r; }
    }
    n *= exp(lg);
    if (n > o.n) { o.n = n; o.radius = rad; }
  }
  return o;
}
