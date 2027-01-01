// source: curled dry autumn leaf lamina and interspersed fallen woodland twigs (final--wood-1600.png)
const BLADE_SHARE = 0.82;
const TWIG_HALF_WIDTH = 0.075;
const TWIG_HALF_LENGTH = 0.48;

fn fallenLeaf(id: u32, to: vec2f, r: MaterialRow, sizeM: f32, fp: f32) -> vec4f {
  let angle = 6.2831853 * mr(id, 0);
  let along = vec2f(cos(angle), sin(angle));
  let across = vec2f(-along.y, along.x);
  let x = dot(to, along);
  let y = dot(to, across);
  let fold = r.piece.y / r.piece.x;
  let isTwig = r.layers > 0u && mr(id, 5) > BLADE_SHARE;
  if (isTwig) {
    let halfW = TWIG_HALF_WIDTH * r.own[7];
    let bendY = y - 0.08 * (mr(id, 3) - 0.5) * x * x;
    let margin = min(halfW - abs(bendY), TWIG_HALF_LENGTH - abs(x));
    let u = clamp(bendY / max(halfW, 1e-4), -1.0, 1.0);
    let rise = fold * (1.35 * sqrt(max(0.02, 1.0 - u * u)) + 0.3 * (mr(id, 4) - 0.5) * x);
    let sideways = -fold * 1.35 * u / max(halfW * sqrt(max(0.04, 1.0 - u * u)), 1e-4);
    return vec4f(margin, rise, across * sideways);
  }
  let width = 0.5 * r.own[7] * (0.78 + 0.44 * mr(id, 1));
  let span = clamp(1.0 - 4.0 * x * x, 0.0, 1.0);
  let asym = 0.14 * (mr(id, 4) - 0.5) * x * span;
  let yc = y - asym;
  // source: natural lobed and wavy dried leaf outline tapering cleanly to both tips
  let lobe = 1.0 + 0.15 * sin(12.56637 * x + 6.2831853 * mr(id, 3)) * smoothstep(0.0, 0.25, abs(yc)) * shows(0.18 * sizeM, fp);
  let margin = width * span * (0.88 + 0.24 * (0.5 - x)) * lobe - abs(yc);
  let rib = max(1e-6, r.own[9]);
  let near = shows(rib * sizeM, fp);
  let rounded = sqrt(yc * yc + rib * rib);
  let arch = rib / rounded;
  // source: folded midrib lamina with dry outer-edge upward curl and lengthwise twist
  let rimU = max(0.0, abs(yc) / max(width, 1e-4) - 0.42);
  let curlAmp = select(0.0, 1.25 * (0.65 + 0.7 * mr(id, 6)), r.layers > 0u);
  let twist = select(0.0, 0.55 * (mr(id, 8) - 0.5), r.layers > 0u);
  let crown = fold * (1.0 - rounded / width + 1.35 * x * x + curlAmp * rimU * rimU + twist * x * (yc / max(width, 1e-4)));
  let pitch = r.own[8];
  let turn = 6.2831853 / pitch;
  let phase = turn * (x + rounded);
  let amplitude = shows(pitch * sizeM, fp) * rib * r.own[1];
  let ridge = amplitude * cos(phase);
  let grade = amplitude * turn * sin(phase);
  let rise = crown + near * rib * arch + ridge;
  let rimGrad = select(0.0, 2.0 * curlAmp * rimU * sign(yc) / max(width, 1e-4), rimU > 0.0);
  let sideways = (yc / rounded) * (fold / width + near * arch * arch + grade) - fold * (rimGrad + twist * x / max(width, 1e-4));
  let lengthwise = fold * (2.7 * x + twist * yc / max(width, 1e-4)) - grade;
  return vec4f(margin, rise, across * sideways - along * lengthwise);
}
