// source: parabolic margins, folded lamina and tapering rib in the proportions of the leaf design
fn fallenLeaf(id: u32, to: vec2f, r: MaterialRow, sizeM: f32, fp: f32) -> vec4f {
  let angle = 6.2831853 * mr(id, 0);
  let along = vec2f(cos(angle), sin(angle));
  let across = vec2f(-along.y, along.x);
  let x = dot(to, along);
  let y = dot(to, across);
  let width = 0.5 * r.own[7];
  let margin = width * (1.0 - 4.0 * x * x) - abs(y);
  let rib = max(1e-6, r.own[9]);
  let near = shows(rib * sizeM, fp);
  let rounded = sqrt(y * y + rib * rib);
  let arch = rib / rounded;
  let fold = r.piece.y / r.piece.x;
  let crown = fold * (1.0 - rounded / width + x * x);
  let pitch = r.own[8];
  let turn = 6.2831853 / pitch;
  let phase = turn * (x + rounded);
  let amplitude = shows(pitch * sizeM, fp) * rib * r.own[1];
  let ridge = amplitude * cos(phase);
  let grade = amplitude * turn * sin(phase);
  let rise = crown + near * rib * arch + ridge;
  let sideways = y / rounded * (fold / width + near * arch * arch + grade);
  let lengthwise = 2.0 * fold * x - grade;
  return vec4f(margin, rise, across * sideways - along * lengthwise);
}
