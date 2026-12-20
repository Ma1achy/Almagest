// Display experiment only. Keep the producer's continuum/line split and
// the active filter's flux. dust_emit was zeroed before the LOD test.
// Neither the population reduction nor the tree may read this SED again.
export function compactSources(source) {
  function patch(old, replacement) {
    if (source.split(old).length !== 2) throw Error('Changed source projection: ' + old);
    source = source.replace(old, () => replacement);
  }
  patch('if (!is_star_like) {', `let compact = archetype == VOLUME_CLUSTER ||
      (archetype == ARCHETYPE_HII_NEBULA && splat_scores(sp).w >= 2.);
  if (!is_star_like && !compact) {`);
  patch('if (nuclear_point(pop_u))', 'if (!compact && nuclear_point(pop_u))');
  patch('if (max_flux_raw <= 0.)', 'if (!compact && max_flux_raw <= 0.)');
  // Match the projected second radial moment. The existing negative sigma
  // path integrates a circular Gaussian over pixel edges using erf.
  patch('let half_width = select(2., 5.5 * obs.low_origin.w + .5, sp.quat.w == 2.);',
    `var sigma = select(0., obs.low_origin.w, sp.quat.w == 2.);
    if (compact) {
      let q = sp.quat * inverseSqrt(max(dot(sp.quat,sp.quat),1e-20));
      let jx = r0 + slope.x*r2;
      let jy = r1 + slope.y*r2;
      let x = (jx + 2.*cross(q.xyz, cross(q.xyz,jx)-q.w*jx))*sp.scale;
      let y = (jy + 2.*cross(q.xyz, cross(q.xyz,jy)-q.w*jy))*sp.scale;
      sigma = max(.01,s_eff_s*sqrt(.5*(dot(x,x)+dot(y,y))));
    }
    let half_width = select(2., 5.5*sigma+.5, sigma>0.);`);
  patch('select(1. - transmission_weight, -obs.low_origin.w, sp.quat.w == 2.)',
    'select(1. - transmission_weight, -sigma, sigma>0.)');
  return source;
}
