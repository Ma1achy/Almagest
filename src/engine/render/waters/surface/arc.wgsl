// source: OURS, the point of weights w in a flat triangle of corners p lies at |sum w p|^2 = sum w |p|^2 - sum of w_i w_j |p_i - p_j|^2 from the middle of the ball; the last sum is what the ball stands over it
fn water_under_ball(weights: vec3f, sides2: vec3f) -> f32 {
  return dot(weights * weights.yzx, sides2);
}

// source: OURS, the ray that meets the flat triangle goes on or comes back to where it meets the ball itself; by how much its length is multiplied
// source: ESTIMATE, a flattened world is taken as the ball through this place, its curve up to a third off at 14 per cent of flattening; reckoned for a world of 4000 km, triangles a quarter as wide as they are far and 1000 px to the radian: under 0.001 px from the shore, 0.07 px at 100 km, 0.7 px at 1000 km
fn water_to_ball(relative: vec3f, placeM: vec3f, underM2: f32) -> f32 {
  let eyeM = length(relative);
  let climb = dot(relative / eyeM, placeM);
  let least = abs(climb) + sqrt(climb * climb + underM2);
  let further = select(1.0, -1.0, climb < 0.0) * underM2 / least;
  // source: OURS, an eye between the flat triangle and the ball keeps the flat one
  let turns = further > -eyeM && underM2 > 0.0;
  return select(1.0, (eyeM + further) / eyeM, turns);
}
