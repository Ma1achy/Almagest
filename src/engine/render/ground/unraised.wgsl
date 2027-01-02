  let room = select(vec2f(RELIEF_CELLS) - uv, uv, along > vec2f(0.0)) / max(abs(along), vec2f(1e-20));
  let highM = share * max(reliefPages[row].bounds.y, 0.0) + select(0.0, 0.5 * facetCircle(vertex.triangle, uv).wide2 / max(ballM, 1.0), ballM > 0.0);
  back = max(0.0, min(min(room.x, room.y), min(length(vertex.toEyeM), select(1e30, (highM - raisedM) / -fall, fall < 0.0))));
