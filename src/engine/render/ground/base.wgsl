  var p = vertex;
  // #place moved
  let page = p.page;
  let index = pages[page].body;
  let body = atmosphere(index);
  var face = pages[page].facets[p.triangle];
  // #place turned
  let restM = face.restM + p.offsetM;
  var pointM = vec3f(face.cell) * GROUND_CELL + restM;
  var up = normalize(pointM);
  var altitudeM = face.altitudeM + dot(up, p.offsetM);
  // #place height
  let aboveM = altitudeM - figureRiseM(body, up);
  up = levelUp(body, up);
  var area = groundSupport(face.cell, restM);
  let eye = normalize(p.toEyeM);
  let rows = array<u32, 9>(soilRow(index, 0u), soilRow(index, 1u), soilRow(index, 2u), soilRow(index, 3u),
    soilRow(index, 4u), soilRow(index, 5u), soilRow(index, 6u), soilRow(index, 7u), soilRow(index, 8u));
  var cover = pageCover(rows, p);
  let cause = Cause(0.0, -1.0, dot(face.normal, up), body.age);
