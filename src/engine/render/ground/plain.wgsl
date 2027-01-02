// source: OURS, the plainest law of ground: each soil sends back its mean light, matte and dry, with nothing of its grains
fn lawSkin(cover: GroundCover, face: Facet, restM: vec3f, up: vec3f, altitudeM: f32, eye: vec3f, texelM: f32, fp: f32) -> GroundSkin {
  var most = 0u;
  for (var i = 1u; i < 9u; i++) { if (cover.weights[i] > cover.weights[most]) { most = i; } }
  var skin: GroundSkin;
  skin.index = most;
  skin.recipe = unpack_material(cover.rows[most]);
  skin.matter = matter_of(skin.recipe, face.normal);
  skin.optics = matter_skin(skin.matter);
  skin.optics.loose = looseShare(cover);
  skin.optics.n = face.normal;
  skin.optics.coat_n = face.normal;
  skin.optics.glint_n = face.normal;
  skin.optics.glint = 0.0;
  skin.optics.mirror = vec3f(0.0);
  skin.optics.clear = 1.0;
  skin.optics.sent = sentBack(pages[pixelOnPage.page].body, ownSoils(cover.weights));
  skin.optics.warm = vec3f(1.0) - skin.optics.sent;
  // source: a mineral of index 1.5 sends back 0.04 at its front
  skin.optics.front = 0.04;
  skin.optics.rough = 1.0;
  skin.optics.open = 1.0;
  return skin;
}
