// Places on a sphere's ground from an origin near the camera, on the ground's axes, metres (src/engine/worlds/ground.ts).
struct Ground { rows: array<vec4f, 3> }

fn ground_to_eye(g: Ground, p: vec3f) -> vec3f {
  let q = vec4f(p, 1.0);
  return vec3f(dot(g.rows[0], q), dot(g.rows[1], q), dot(g.rows[2], q));
}
fn eye_to_ground(g: Ground, v: vec3f) -> vec3f {
  let d = v - vec3f(g.rows[0].w, g.rows[1].w, g.rows[2].w);
  return g.rows[0].xyz * d.x + g.rows[1].xyz * d.y + g.rows[2].xyz * d.z;
}
