// #import ./types.wgsl
// #import ./air.wgsl
// #import ./light.wgsl

struct SweepUniform {
  boundIndex: u32,
  gridIndex: u32,
  layerIndex: u32,
  directionFlag: u32,
}

@group(0) @binding(14) var<uniform> sweepUniform: SweepUniform;
@group(0) @binding(15) var<storage, read_write> sweepCells: array<vec4f>;

fn sweepCellIndex(grid: VolumeLightGrid, ix: u32, iy: u32, iz: u32, slot: u32) -> u32 {
  return grid.cellFirst + ((iz * grid.ny + iy) * grid.nx + ix) * VOL_LIGHT_STRIDE + slot;
}

fn sweepCellPoint(grid: VolumeLightGrid, rel: vec3f) -> vec3f {
  if (grid.surfaceM > 0.0) {
    let u = grid.originM.x + (rel.x - 0.5) * grid.sizeM.x;
    let v = grid.originM.y + (rel.y - 0.5) * grid.sizeM.y;
    let h = grid.baseM + rel.z * grid.sizeM.z;
    let dir = normalize(grid.axisZ * grid.surfaceM + grid.axisX * u + grid.axisY * v);
    return dir * (grid.surfaceM + h);
  }
  return grid.originM
    + grid.axisX * (rel.x * grid.sizeM.x)
    + grid.axisY * (rel.y * grid.sizeM.y)
    + grid.axisZ * (rel.z * grid.sizeM.z);
}

fn sweepReadPlane(grid: VolumeLightGrid, uv: vec2f, iz: u32, slot: u32) -> vec4f {
  let dims = vec2f(f32(grid.nx), f32(grid.ny));
  let xy = clamp(uv * dims - vec2f(0.5), vec2f(0.0), dims - vec2f(1.0001));
  let i0 = vec2u(u32(xy.x), u32(xy.y));
  let i1 = min(i0 + vec2u(1u), vec2u(grid.nx - 1u, grid.ny - 1u));
  let f = xy - vec2f(i0);
  let c00 = sweepCells[sweepCellIndex(grid, i0.x, i0.y, iz, slot)];
  let c10 = sweepCells[sweepCellIndex(grid, i1.x, i0.y, iz, slot)];
  let c01 = sweepCells[sweepCellIndex(grid, i0.x, i1.y, iz, slot)];
  let c11 = sweepCells[sweepCellIndex(grid, i1.x, i1.y, iz, slot)];
  return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}

fn sweepLightCell(boundIndex: u32, gridIndex: u32, ix: u32, iy: u32, iz: u32, directionFlag: u32) {
  let bound = volumeBounds[boundIndex];
  let grid = volumeLightGrids[gridIndex];
  if (ix >= grid.nx || iy >= grid.ny) { return; }
  let cellSize = grid.sizeM / vec3f(f32(grid.nx), f32(grid.ny), f32(grid.nz));
  let cellFootM = max(cellSize.x, max(cellSize.y, cellSize.z)) * 0.55;
  let rel = vec3f(f32(ix) + 0.5, f32(iy) + 0.5, f32(iz) + 0.5) / vec3f(f32(grid.nx), f32(grid.ny), f32(grid.nz));
  let pointM = sweepCellPoint(grid, rel);

  let m = volumeMedium(pointM, cellFootM, boundIndex);
  let extMean = (m.extinctionPerM.x + m.extinctionPerM.y + m.extinctionPerM.z) / 3.0;
  let dz = cellSize.z;

  if (directionFlag == 0u) {
    var tau01 = vec4f(0.0);
    var tau23 = vec4f(0.0);
    let lamps = min(bound.lampCount, 4u);
    for (var li = 0u; li < lamps; li++) {
      let lamp = volumeLamps[bound.lampFirst + li];
      if (lamp.kind == 1u) { continue; }
      let dir = lamp.direction * 1.0;
      let upCos = max(abs(dot(grid.axisZ, dir)), 0.06);
      let pathM = min(dz / upCos, max(grid.sizeM.x, grid.sizeM.y) * 0.5);
      var aboveTau = 0.0;
      if (iz + 1u < grid.nz) {
        let upPoint = pointM + dir * pathM;
        let upRel = volumeGridRel(grid, upPoint);
        if (all(upRel.xy >= vec2f(0.0)) && all(upRel.xy <= vec2f(1.0))) {
          let prev = sweepReadPlane(grid, upRel.xy, iz + 1u, select(1u, 0u, li < 2u));
          aboveTau = select(select(prev.z, prev.x, li == 2u), select(prev.z, prev.x, li == 0u), li < 2u);
        }
      }
      var segTau = 0.0;
      let sub = 4u;
      for (var s = 0u; s < sub; s++) {
        let midP = pointM + dir * (pathM * (f32(s) + 0.5) / f32(sub));
        let sm = volumeMedium(midP, cellFootM, boundIndex);
        segTau += ((sm.extinctionPerM.x + sm.extinctionPerM.y + sm.extinctionPerM.z) / 3.0) * (pathM / f32(sub));
      }
      let total = min(aboveTau + segTau, 120.0);
      if (li == 0u) { tau01.x = total; }
      else if (li == 1u) { tau01.z = total; }
      else if (li == 2u) { tau23.x = total; }
      else { tau23.z = total; }
    }
    var skyAbove = 1.0;
    if (iz + 1u < grid.nz) {
      let prevSky = sweepCells[sweepCellIndex(grid, ix, iy, iz + 1u, 2u)].w;
      skyAbove = prevSky / (1.0 + 0.14 * extMean * dz);
    } else {
      skyAbove = 1.0 / (1.0 + 0.07 * extMean * dz);
    }
    sweepCells[sweepCellIndex(grid, ix, iy, iz, 0u)] = tau01;
    sweepCells[sweepCellIndex(grid, ix, iy, iz, 1u)] = tau23;
    sweepCells[sweepCellIndex(grid, ix, iy, iz, 2u)] = vec4f(grid.skyNmgy * (skyAbove / (2.0 * VOL_PI)), skyAbove);
    sweepCells[sweepCellIndex(grid, ix, iy, iz, 4u)] = vec4f(0.0, 0.0, 0.0, 1.0);
  } else {
    var tau01 = sweepCells[sweepCellIndex(grid, ix, iy, iz, 0u)];
    var tau23 = sweepCells[sweepCellIndex(grid, ix, iy, iz, 1u)];
    var groundBelow = 1.0;
    if (iz > 0u) {
      let prevBelow = sweepCells[sweepCellIndex(grid, ix, iy, iz - 1u, 3u)].w;
      groundBelow = prevBelow / (1.0 + 0.14 * extMean * dz);
    } else {
      groundBelow = 1.0 / (1.0 + 0.07 * extMean * dz);
    }
    let lamps = min(bound.lampCount, 4u);
    for (var li = 0u; li < lamps; li++) {
      let lamp = volumeLamps[bound.lampFirst + li];
      if (lamp.kind == 1u) { continue; }
      let dir = lamp.direction * 1.0;
      let upCos = max(abs(dot(grid.axisZ, dir)), 0.06);
      let pathM = min(dz / upCos, max(grid.sizeM.x, grid.sizeM.y) * 0.5);
      var belowTau = 0.0;
      if (iz > 0u) {
        let dnPoint = pointM - dir * pathM;
        let dnRel = volumeGridRel(grid, dnPoint);
        if (all(dnRel.xy >= vec2f(0.0)) && all(dnRel.xy <= vec2f(1.0))) {
          let prev = sweepReadPlane(grid, dnRel.xy, iz - 1u, select(1u, 0u, li < 2u));
          belowTau = select(select(prev.w, prev.y, li == 2u), select(prev.w, prev.y, li == 0u), li < 2u);
        }
      }
      let total = min(belowTau + extMean * pathM, 120.0);
      if (li == 0u) { tau01.y = total; }
      else if (li == 1u) { tau01.w = total; }
      else if (li == 2u) { tau23.y = total; }
      else { tau23.w = total; }
    }
    let skyRec = sweepCells[sweepCellIndex(grid, ix, iy, iz, 2u)];
    let skyDown = grid.skyNmgy * (skyRec.w / (2.0 * VOL_PI));
    let groundUp = grid.groundNmgy * (groundBelow / (2.0 * VOL_PI));
    let sh0 = skyDown + groundUp;
    let dipole = skyDown - groundUp;
    sweepCells[sweepCellIndex(grid, ix, iy, iz, 0u)] = tau01;
    sweepCells[sweepCellIndex(grid, ix, iy, iz, 1u)] = tau23;
    sweepCells[sweepCellIndex(grid, ix, iy, iz, 2u)] = vec4f(sh0, skyRec.w);
    sweepCells[sweepCellIndex(grid, ix, iy, iz, 3u)] = vec4f(dipole * grid.axisZ.x, groundBelow);
    sweepCells[sweepCellIndex(grid, ix, iy, iz, 4u)] = vec4f(dipole * grid.axisZ.y, sweepCells[sweepCellIndex(grid, ix, iy, iz, 4u)].w);
    sweepCells[sweepCellIndex(grid, ix, iy, iz, 5u)] = vec4f(dipole * grid.axisZ.z, 0.0);
  }
}

// source: planet-clouds sunvol.rs, top-down plane sweep accumulating lamp optical depth and L0+L1 SH bounced light.
@compute @workgroup_size(8, 8)
fn sweepLightPlane(@builtin(global_invocation_id) id: vec3u) {
  sweepLightCell(sweepUniform.boundIndex, sweepUniform.gridIndex, id.x, id.y, sweepUniform.layerIndex, sweepUniform.directionFlag);
}
