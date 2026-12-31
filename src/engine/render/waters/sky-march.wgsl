let view = airPaths[slot];
let origin = view.eyeKm + view.direction * (path.surfaceM * 1e-3);
let ends = airSphereEnds(origin, direction, airHead(base, AIR_H_RADIUS_KM), airHead(base, AIR_H_TOP_KM));
let segment = AirSegment(0.0, ends.topFarKm, true, true, 4096u, air.primOff, view.seed, false, false);
let back = airInterval(segment, base, origin, direction, 1.0 / compose_cfg.focalPx, false, false);
waterSteps += back.steps;
return airCameraBands(blocks.y, back).light;
