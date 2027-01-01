fn herb_lies_to(even: vec3f, across: vec3f, v: vec3f) -> vec3f {
  return vec3f(even.x * v.x + across.x * v.y + across.z * v.z, across.x * v.x + even.y * v.y + across.y * v.z, across.z * v.x + across.y * v.y + even.z * v.z);
}
// source: Heitz, Dupuy, Crassin and Dachsbacher (2015), The SGGX microflake distribution, listing 3: the normals that an even skin shows to the eye, by a place on the half ball; the half ball by the corners of a stroke, and `lean`, how much it turns to the eye, so that its mean is that of the leaves it stands for
fn herb_even(even: vec3f, off: vec3f, eye: vec3f, side: vec3f, put: vec2f, lean: f32) -> vec3f {
  let k = normalize(side - dot(side, eye) * eye + vec3f(1e-6, 0.0, 0.0));
  let j = cross(k, eye);
  let to_eye = herb_lies_to(even, off, eye);
  let to_j = herb_lies_to(even, off, j);
  let ii = max(dot(eye, to_eye), 1e-4);
  let kk = max(dot(k, herb_lies_to(even, off, k)), 1e-4);
  let jj = max(dot(j, to_j), 1e-4);
  let kj = dot(k, to_j);
  let ki = dot(k, to_eye);
  let ji = dot(j, to_eye);
  let det = max(kk * jj * ii - kj * kj * ii - ki * ki * jj - ji * ji * kk + 2.0 * kj * ki * ji, 1e-6);
  let rest = sqrt(max(jj * ii - ji * ji, 1e-6));
  let root = sqrt(ii);
  let x = 1.3 * put.x * sqrt(det) / rest - 0.9 * put.y * (ki * ji - kj * ii) / (rest * root) + lean * ki / root;
  let y = 0.9 * put.y * rest / root + lean * ji / root;
  let z = lean * root;
  return x * k + y * j + z * eye;
}
