// source: OURS, the point of weights w in a flat triangle of corners p lies at |sum w p|^2 = sum w |p|^2 - sum of w_i w_j |p_i - p_j|^2 from the middle of the ball; the last sum is what the ball stands over it
fn water_under_ball(weights: vec3f, sides2: vec3f) -> f32 {
  return dot(weights * weights.yzx, sides2);
}

// source: OURS, the ray that meets the flat triangle goes on or comes back to where it meets the ball itself; by how much its length is multiplied
fn water_to_ball(relative: vec3f, placeM: vec3f, underM2: f32) -> f32 {
  let eyeM = length(relative);
  let climb = dot(relative / eyeM, placeM);
  let least = abs(climb) + sqrt(climb * climb + underM2);
  let further = select(1.0, -1.0, climb < 0.0) * underM2 / least;
  // source: OURS, an eye between the flat triangle and the ball keeps the flat one
  let turns = further > -eyeM && underM2 > 0.0;
  return select(1.0, (eyeM + further) / eyeM, turns);
}
