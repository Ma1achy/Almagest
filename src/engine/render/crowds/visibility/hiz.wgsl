struct HizParams {
  srcWidth: u32,
  srcHeight: u32,
  dstWidth: u32,
  dstHeight: u32,
  srcOffset: u32,
  dstOffset: u32,
  pad0: u32,
  pad1: u32,
}

@group(0) @binding(0) var<uniform> hiz_cfg: HizParams;
@group(0) @binding(1) var<storage, read> depth_input: array<f32>;
@group(0) @binding(2) var<storage, read_write> hiz_pyramid: array<f32>;

@compute @workgroup_size(8, 8, 1)
fn hizSeed(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= hiz_cfg.dstWidth || gid.y >= hiz_cfg.dstHeight) { return; }
  let sx = min(hiz_cfg.srcWidth - 1u, (gid.x * hiz_cfg.srcWidth) / hiz_cfg.dstWidth);
  let sy = min(hiz_cfg.srcHeight - 1u, (gid.y * hiz_cfg.srcHeight) / hiz_cfg.dstHeight);
  let ex = max(sx + 1u, min(hiz_cfg.srcWidth, ((gid.x + 1u) * hiz_cfg.srcWidth) / hiz_cfg.dstWidth));
  let ey = max(sy + 1u, min(hiz_cfg.srcHeight, ((gid.y + 1u) * hiz_cfg.srcHeight) / hiz_cfg.dstHeight));
  var farthest = 1.0;
  for (var y = sy; y < ey; y++) {
    let row = y * hiz_cfg.srcWidth;
    for (var x = sx; x < ex; x++) {
      farthest = min(farthest, depth_input[row + x]);
    }
  }
  hiz_pyramid[hiz_cfg.dstOffset + gid.y * hiz_cfg.dstWidth + gid.x] = farthest;
}

@compute @workgroup_size(8, 8, 1)
fn hizReduce(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= hiz_cfg.dstWidth || gid.y >= hiz_cfg.dstHeight) { return; }
  let sx = gid.x * 2u;
  let sy = gid.y * 2u;
  let x1 = min(sx + 1u, hiz_cfg.srcWidth - 1u);
  let y1 = min(sy + 1u, hiz_cfg.srcHeight - 1u);
  let base = hiz_cfg.srcOffset;
  let sw = hiz_cfg.srcWidth;

  var zMin = min(
    min(hiz_pyramid[base + sy * sw + sx], hiz_pyramid[base + sy * sw + x1]),
    min(hiz_pyramid[base + y1 * sw + sx], hiz_pyramid[base + y1 * sw + x1]),
  );

  // source: conservative odd-dimension Hi-Z reduction (Greene et al. 1993) folds trailing edge texels into last column/row.
  let extraX = (hiz_cfg.srcWidth & 1u) != 0u && gid.x == hiz_cfg.dstWidth - 1u && sx + 2u < hiz_cfg.srcWidth;
  let extraY = (hiz_cfg.srcHeight & 1u) != 0u && gid.y == hiz_cfg.dstHeight - 1u && sy + 2u < hiz_cfg.srcHeight;
  if (extraX) {
    let x2 = sx + 2u;
    zMin = min(zMin, min(hiz_pyramid[base + sy * sw + x2], hiz_pyramid[base + y1 * sw + x2]));
  }
  if (extraY) {
    let y2 = sy + 2u;
    zMin = min(zMin, min(hiz_pyramid[base + y2 * sw + sx], hiz_pyramid[base + y2 * sw + x1]));
  }
  if (extraX && extraY) {
    zMin = min(zMin, hiz_pyramid[base + (sy + 2u) * sw + (sx + 2u)]);
  }
  hiz_pyramid[hiz_cfg.dstOffset + gid.y * hiz_cfg.dstWidth + gid.x] = zMin;
}
