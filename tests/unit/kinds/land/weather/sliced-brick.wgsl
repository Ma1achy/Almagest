// #import ../../../../../src/engine/render/debug-picture/pass.wgsl
// #import ../../../../../src/engine/render/shaders/srgb.wgsl
struct CloudTile {
  rect: vec4f,
  brick: u32,
  frame: u32,
  exposure: f32,
  spare: f32,
}
struct Brick {
  leastM: vec3f, edgeM: f32,
  eyeM: vec3f, surfaceM: f32,
  heightM: f32, side: f32, groundPass: f32, axis: f32,
  first: u32, count: u32, offset: u32, groundStart: u32,
}
struct Layer {
  baseM: f32, topM: f32, start: f32, thicknessM: f32,
  levels: f32, belowM: f32, aboveM: f32, spare: f32,
}
@group(0) @binding(4) var<storage, read> tiles: array<CloudTile>;
@group(0) @binding(5) var<storage, read> bricks: array<Brick>;
@group(0) @binding(6) var<storage, read> layers: array<Layer>;
@group(0) @binding(7) var<storage, read> density: array<vec4f>;

struct CloudVertex {
  @builtin(position) position: vec4f,
  @location(0) @interpolate(flat) tile: u32,
}
@vertex fn cloudVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) tile: u32) -> CloudVertex {
  let rect = tiles[tile].rect;
  let xy = mix(rect.xy, rect.zw, corner(i));
  return CloudVertex(vec4f(xy * pixels() + vec2f(-1, 1), 0, 1), tile);
}

// source: roots of |eye + t ray|² = (radius + height)², with the nearer root evaluated by the product of roots.
fn crossings(brick: Brick, projectionM: f32, heightM: f32) -> vec2f {
  let delta = (brick.heightM - heightM) * (2.0 * brick.surfaceM + brick.heightM + heightM);
  let root = sqrt(max(0.0, projectionM * projectionM - delta));
  let large = -projectionM - select(-root, root, projectionM >= 0.0);
  if (root == 0.0) { return vec2f(-projectionM); }
  let small = delta / large;
  return vec2f(min(small, large), max(small, large));
}

fn planeAt(brick: Brick, start: u32, point: vec3f) -> vec4f {
  let axis = u32(brick.axis);
  let uv = vec2f(point[(axis + 1u) % 3u], point[(axis + 2u) % 3u]);
  let xy = clamp(uv * brick.side - 0.5, vec2f(0), vec2f(brick.side - 1.0));
  let lo = vec2u(u32(xy.x), u32(xy.y));
  let hi = min(lo + 1u, vec2u(u32(brick.side) - 1u));
  let base = brick.offset + start;
  let a = base + lo.y * u32(brick.side);
  let b = base + hi.y * u32(brick.side);
  let f = fract(xy);
  return mix(mix(density[a + lo.x], density[a + hi.x], f.x), mix(density[b + lo.x], density[b + hi.x], f.x), f.y);
}

struct CloudRead { value: vec4f, reads: u32 }
fn readCloud(brick: Brick, layer: Layer, point: vec3f, heightM: f32) -> CloudRead {
  let position = (heightM - layer.baseM) * layer.levels / (layer.topM - layer.baseM) - 0.5;
  let z = clamp(position, 0.0, layer.levels - 1.0);
  let stride = u32(brick.side * brick.side);
  let base = u32(layer.start) + u32(z) * stride;
  let low = planeAt(brick, base, point);
  if (position < 0.0 && layer.belowM > 0.0) {
    let weight = -position * 2.0 * layer.thicknessM / (layer.thicknessM + layer.belowM);
    return CloudRead(mix(low, planeAt(brick, base - stride, point), weight), 8u);
  }
  if (position > z && layer.aboveM > 0.0) {
    let weight = (position - z) * 2.0 * layer.thicknessM / (layer.thicknessM + layer.aboveM);
    return CloudRead(mix(low, planeAt(brick, base + stride, point), weight), 8u);
  }
  if (fract(z) == 0.0) { return CloudRead(low, 4u); }
  return CloudRead(mix(low, planeAt(brick, base + stride, point), fract(z)), 8u);
}

fn cloudAt(brick: Brick, layer: Layer, point: vec3f, heightM: f32) -> vec4f {
  return readCloud(brick, layer, point, heightM).value;
}

struct CloudRay { light: vec3f, transmission: f32, firstM: f32, samples: u32, reads: u32 }
fn cloudRay(brick: Brick, ray: vec3f) -> CloudRay {
  var result = CloudRay(vec3f(0), 1.0, 0.0, 0u, 0u);
  var startM = 0.0;
  var endM = length(brick.leastM) + sqrt(3.0) * brick.edgeM;
  for (var i = 0u; i < 3u; i++) {
    let low = brick.leastM[i];
    let high = low + brick.edgeM;
    if (ray[i] == 0.0) {
      if (low > 0.0 || high <= 0.0) { return result; }
    } else {
      let a = low / ray[i];
      let b = high / ray[i];
      startM = max(startM, min(a, b));
      endM = min(endM, max(a, b));
    }
  }
  if (endM <= startM) { return result; }
  let projectionM = dot(brick.eyeM, ray);
  let ground = crossings(brick, projectionM, 0.0);
  let lands = ground.x >= 0.0 && ground.x < ground.y;
  let stopM = select(endM, min(endM, ground.x), lands);
  if (stopM < startM) { return result; }
  for (var leg = 0u; leg < 2u; leg++) {
    let inward = leg == 0u;
    if ((inward && -projectionM <= startM) || (!inward && -projectionM >= stopM)) { continue; }
    for (var j = 0u; j < brick.count; j++) {
      let k = select(j, brick.count - 1u - j, inward);
      let layer = layers[brick.first + k];
      let bottom = crossings(brick, projectionM, layer.baseM);
      let top = crossings(brick, projectionM, layer.topM);
      let a = max(startM, select(bottom.y, top.x, inward));
      let b = min(stopM, select(top.y, bottom.x, inward));
      if (b <= a) { continue; }
      let stepSizeM = min(brick.edgeM / brick.side, max(1.0, layer.thicknessM));
      let steps = max(1u, u32(ceil((b - a) / stepSizeM)));
      let stepM = (b - a) / f32(steps);
      for (var n = 0u; n < steps; n++) {
        let distanceM = a + (f32(n) + 0.5) * stepM;
        let point = (ray * distanceM - brick.leastM) / brick.edgeM;
        // source: rationalised change in radius along a ray, retaining height near a large sphere.
        let radiusM = brick.surfaceM + brick.heightM;
        let delta = distanceM * (distanceM + 2.0 * projectionM);
        let heightM = brick.heightM + delta / (radiusM + sqrt(max(0.0, radiusM * radiusM + delta)));
        let sample = readCloud(brick, layer, point, heightM);
        let voxel = sample.value;
        result.reads += sample.reads;
        result.samples += 1u;
        if (voxel.w <= 0.0) { continue; }
        if (result.transmission == 1.0) { result.firstM = a + f32(n) * stepM; }
        let depth = stepM * voxel.w;
        let keep = exp(-depth);
        result.light += result.transmission * (1.0 - keep) * (voxel.xyz / voxel.w);
        result.transmission *= keep;
      }
    }
  }
  if (brick.groundPass < 1.0 && lands && ground.x > startM && ground.x <= endM) {
    if (result.transmission == 1.0) { result.firstM = ground.x; }
    let point = (ray * ground.x - brick.leastM) / brick.edgeM;
    result.reads += 4u;
    result.transmission *= planeAt(brick, brick.groundStart, point).w;
  }
  return result;
}

struct CloudPixel { @location(0) colour: vec4f, @builtin(frag_depth) depth: f32 }
@fragment fn cloudPixel(vertex: CloudVertex) -> CloudPixel {
  let tile = tiles[vertex.tile];
  let view = views[tile.frame];
  let xy = vertex.position.xy - vec2f(1.0 / view.pixelX, -1.0 / view.pixelY);
  let ray = normalize(view.right * xy.x + view.down * xy.y - view.back * view.focalPx);
  let result = cloudRay(bricks[tile.brick], ray);
  if (result.transmission >= 1.0) { discard; }
  let alpha = 1.0 - result.transmission;
  let colour = linear_to_srgb(result.light * tile.exposure / alpha);
  return CloudPixel(vec4f(alpha * colour, alpha), nearM / max(nearM, -dot(ray, view.back) * result.firstM));
}
