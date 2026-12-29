// Appended to the march (dust-volume-march.wgsl): the galaxy's dust column and light between the eye and a star system,
// from a few whole rays that stop there. `band` holds the pixel it lies on and its depth, less the axial shift.
const FRONT_RAYS = 4u;
@compute @workgroup_size(1)
fn layer_front() {
  let at = bitcast<vec3f>(band.xyz);
  let near = obs.reserved0.z - obs.screen_cfg.z;
  var sum = vec4f(0.0);
  if (clips[0].cfg.y > 0.5 && at.z > near) {
    for (var i = 0u; i < FRONT_RAYS; i++) {
      m_aim(at.xy, (f32(i) + 0.5) / f32(FRONT_RAYS));
      _ = m_march(at.xy, near, at.z);
      sum += vec4f(m_tau, l_show(m_emis) * obs.flux_cfg.y / (m_dlen * m_dlen * m_dlen)) / f32(FRONT_RAYS);
    }
  }
  textureStore(out_t, vec2<i32>(0), sum);
}
