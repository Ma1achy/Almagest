// Hand-placed dense gas of H II regions: pillars, trunks, globules, tails and lanes. CPU twin and
// physics: physics/nebular/crafted.ts (craftDensity). Rows sit in vt_tables, in blocks of
// CRF_BLOCK that belong to the front map's atlas cell (volume/crafted-gpu.ts):
//   0        pieces, small bodies
//   1..      a piece, 3 rows: centre (pc from the star), reach | fold place xyz, longest period (pc) |
//            fold depth (pc), contrast, first capsule, capsules
//   73..     a capsule, 3 rows: a, radius | b, radius | densities at a and b (H per cm^3)
//   361..    a small body, 3 rows (crafted-march.wgsl)
const CRF_PIECES: u32 = 24u;
const CRF_CAPS: u32 = 1u + 3u * CRF_PIECES;
const CRF_SEGMENTS: u32 = 96u;
const CRF_BODIES: u32 = CRF_CAPS + 3u * CRF_SEGMENTS;
const CRF_ROUGH: vec2f = vec2f(0.55, 0.5);
const CRF_FINER: f32 = 5.3;
const CRF_FINE_FOLD: f32 = 0.3;

struct CrfSample { n: f32, radius: f32, gap: f32 }

fn crf_tile(u: vec3f) -> vec4f { return textureSampleLevel(t_stir, s_vt, (fract(u) * 64.0 + 0.5) / vec3f(65.0, 65.0, 260.0), 0.0); }

// Crafted gas at p (pc from the star), averaged over about `width` pc. Bits of `ids`: the pieces to look at.
fn crf_density(at: u32, ids: u32, p: vec3f, width: f32) -> CrfSample {
  var o = CrfSample(0.0, 1.0, 1e9);
  var left = ids;
  while (left != 0u) {
    let k = countTrailingZeros(left);
    left &= left - 1u;
    let row = at + 1u + 3u * k;
    let ball = vt_tables[row];
    let away = length(p - ball.xyz) - ball.w;
    if (away > 0.0) { o.gap = min(o.gap, away + 0.2 * ball.w); continue; }
    let place = vt_tables[row + 1u];
    let form = vt_tables[row + 2u];
    let u = p / place.w + place.xyz;
    let c0 = CRF_ROUGH.x * form.y;
    let A = crf_tile(u);
    var push = form.x * A.xyz;
    var lg = c0 * A.w - 0.5 * c0 * c0;
    // Folds finer than the pixel only blur the edge.
    let fine = 1.0 - smoothstep(0.15, 0.6, width * CRF_FINER * 3.0 / place.w);
    if (fine > 0.0) {
      let B = crf_tile(u * CRF_FINER + vec3f(0.37, 0.11, 0.73));
      let c1 = CRF_ROUGH.y * form.y * fine;
      push += form.x * CRF_FINE_FOLD * fine * B.xyz;
      lg += c1 * B.w - 0.5 * c1 * c1;
    }
    let q = p + push;
    let blur = 0.1 * width * width;
    var n = 0.0;
    var rad = 1.0;
    let first = at + CRF_CAPS + 3u * u32(form.z);
    for (var i = 0u; i < u32(form.w); i++) {
      let a = vt_tables[first + 3u * i];
      let b = vt_tables[first + 3u * i + 1u];
      let along = b.xyz - a.xyz;
      let t = clamp(dot(q - a.xyz, along) / max(dot(along, along), 1e-12), 0.0, 1.0);
      let r = mix(a.w, b.w, t);
      let d = distance(q, a.xyz + t * along);
      o.gap = min(o.gap, max(d - 1.6 * r, 0.12 * r));
      let x = d / sqrt(r * r + blur);
      if (x > 2.2) { continue; }
      let nn = vt_tables[first + 3u * i + 2u];
      let m = mix(nn.x, nn.y, t) * exp(-1.5 * x * x * x) * r * r / (r * r + blur);
      if (m > n) { n = m; rad = r; }
    }
    n *= exp(lg);
    if (n > o.n) { o.n = n; o.radius = rad; }
  }
  return o;
}
