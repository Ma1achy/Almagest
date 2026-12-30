struct FftParams {
  img_size: vec2u,
  img_stride: u32,
  flags: u32,
  fft_size: vec2u,
  stage_half: u32,
  stage_radix: u32,
  dir_and_axis: vec4f,
  far_info: vec4f,
}

@group(0) @binding(0) var<uniform> params: FftParams;
@group(0) @binding(1) var<storage, read> src_a: array<vec4f>;
@group(0) @binding(2) var<storage, read> src_b: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> dst_out: array<vec4f>;

const TWO_PI_F = 6.28318530718;

fn cmul(a: vec2f, b: vec2f) -> vec2f {
  return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

fn cexp(angle: f32) -> vec2f {
  return vec2f(cos(angle), sin(angle));
}

@compute @workgroup_size(8, 8)
fn fft_pack_scene(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  let fw = params.fft_size.x;
  let fh = params.fft_size.y;
  if (x >= fw || y >= fh) { return; }

  let iw = params.img_size.x;
  let ih = params.img_size.y;
  let pad_x = (fw - iw) >> 1u;
  let pad_y = (fh - ih) >> 1u;
  let sx_i = i32(x) - i32(pad_x);
  let sy_i = i32(y) - i32(pad_y);

  var rgb = vec3f(0.0);
  if (sx_i >= 0 && sx_i < i32(iw) && sy_i >= 0 && sy_i < i32(ih)) {
    rgb = max(src_a[u32(sy_i) * params.img_stride + u32(sx_i)].rgb, vec3f(0.0));
  } else if ((params.flags & 1u) != 0u) {
    let cx = u32(clamp(sx_i, 0, i32(iw) - 1));
    let cy = u32(clamp(sy_i, 0, i32(ih) - 1));
    let dx = f32(max(0, max(-sx_i, sx_i - i32(iw) + 1)));
    let dy = f32(max(0, max(-sy_i, sy_i - i32(ih) + 1)));
    let margin = max(1.0, params.dir_and_axis.z);
    let fade = clamp(1.0 - max(dx, dy) / margin, 0.0, 1.0);
    let smooth_f = fade * fade * (3.0 - 2.0 * fade);
    rgb = max(src_a[cy * params.img_stride + cx].rgb, vec3f(0.0)) * smooth_f;
  }

  let src_count = u32(params.dir_and_axis.w);
  if (src_count > 0u) {
    let px = f32(sx_i);
    let py = f32(sy_i);
    for (var s = 0u; s < src_count; s++) {
      let sp = src_b[2u * s];
      let flux = src_b[2u * s + 1u].rgb;
      let dx = abs(px - sp.x);
      let dy = abs(py - sp.y);
      if (dx < 1.0 && dy < 1.0) {
        rgb += flux * ((1.0 - dx) * (1.0 - dy));
      }
    }
  }

  dst_out[y * fw + x] = vec4f(rgb.r, rgb.g, rgb.b, 0.0);
}

@compute @workgroup_size(8, 8)
fn fft_stage(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  let fw = params.fft_size.x;
  let fh = params.fft_size.y;
  if (x >= fw || y >= fh) { return; }

  let vertical = params.dir_and_axis.y > 0.5;
  let sign = params.dir_and_axis.x;
  let n = select(fw, fh, vertical);
  let idx = select(x, y, vertical);
  let other = select(y, x, vertical);
  let half = params.stage_half;
  let radix = params.stage_radix;

  if (radix == 4u) {
    let m = 4u * half;
    let q = idx / m;
    let r = idx - q * m;
    let k = r % half;
    let branch = r / half;
    let quarter = n >> 2u;
    let base = q * half + k;

    let p0 = select(other * fw + base, base * fw + other, vertical);
    let p1 = select(other * fw + base + quarter, (base + quarter) * fw + other, vertical);
    let p2 = select(other * fw + base + 2u * quarter, (base + 2u * quarter) * fw + other, vertical);
    let p3 = select(other * fw + base + 3u * quarter, (base + 3u * quarter) * fw + other, vertical);

    let x0 = src_a[p0];
    let x1 = src_a[p1];
    let x2 = src_a[p2];
    let x3 = src_a[p3];

    let ang1 = sign * TWO_PI_F * f32(k) / f32(m);
    let w1 = cexp(ang1);
    let w2 = cexp(2.0 * ang1);
    let w3 = cexp(3.0 * ang1);

    let t1 = vec4f(cmul(x1.xy, w1), cmul(x1.zw, w1));
    let t2 = vec4f(cmul(x2.xy, w2), cmul(x2.zw, w2));
    let t3 = vec4f(cmul(x3.xy, w3), cmul(x3.zw, w3));

    let a0 = x0 + t2;
    let a1 = x0 - t2;
    let b0 = t1 + t3;
    let b1 = t1 - t3;
    let jb1 = select(
      vec4f(b1.y, -b1.x, b1.w, -b1.z),
      vec4f(-b1.y, b1.x, -b1.w, b1.z),
      sign > 0.0,
    );

    var res = a0 + b0;
    if (branch == 1u) {
      res = a1 + jb1;
    } else if (branch == 2u) {
      res = a0 - b0;
    } else if (branch == 3u) {
      res = a1 - jb1;
    }
    dst_out[y * fw + x] = res;
    return;
  }

  let m = 2u * half;
  let q = idx / m;
  let r = idx - q * m;
  let k = r % half;
  let base = q * half + k;
  let n_half = n >> 1u;

  let p0 = select(other * fw + base, base * fw + other, vertical);
  let p1 = select(other * fw + base + n_half, (base + n_half) * fw + other, vertical);
  let x0 = src_a[p0];
  let x1 = src_a[p1];
  let w = cexp(sign * TWO_PI_F * f32(k) / f32(m));
  let t1 = vec4f(cmul(x1.xy, w), cmul(x1.zw, w));
  let out_v = select(x0 - t1, x0 + t1, r < half);
  dst_out[y * fw + x] = out_v;
}

@compute @workgroup_size(8, 8)
fn fft_mul_otf(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  let fw = params.fft_size.x;
  let fh = params.fft_size.y;
  if (x >= fw || y >= fh) { return; }

  let idx = y * fw + x;
  let nx = (fw - x) % fw;
  let ny = (fh - y) % fh;
  let n_idx = ny * fw + nx;

  let z_pos = src_a[idx];
  let z_neg = src_a[n_idx];
  let z_neg_conj = vec2f(z_neg.x, -z_neg.y);

  let fr = 0.5 * (z_pos.xy + z_neg_conj);
  let fg_raw = 0.5 * (z_pos.xy - z_neg_conj);
  let fg = vec2f(fg_raw.y, -fg_raw.x);
  let fb = z_pos.zw;

  let k_pos = src_b[idx];
  let k_neg = src_b[n_idx];
  let k_conj = vec2f(k_neg.x, -k_neg.y);
  let kg_raw = 0.5 * (k_pos.xy - k_conj);

  let out_r = cmul(fr, 0.5 * (k_pos.xy + k_conj));
  let out_g = cmul(fg, vec2f(kg_raw.y, -kg_raw.x));
  let out_b = cmul(fb, k_pos.zw);

  let packed_rg = vec2f(out_r.x - out_g.y, out_r.y + out_g.x);
  dst_out[idx] = vec4f(packed_rg, out_b);
}

@compute @workgroup_size(8, 8)
fn fft_unpack_scene(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  let iw = params.img_size.x;
  let ih = params.img_size.y;
  if (x >= iw || y >= ih) { return; }

  let fw = params.fft_size.x;
  let fh = params.fft_size.y;
  let pad_x = (fw - iw) >> 1u;
  let pad_y = (fh - ih) >> 1u;
  let inv_n = 1.0 / (f32(fw) * f32(fh));

  let v = src_a[(y + pad_y) * fw + (x + pad_x)];
  var rgb = max(vec3f(v.x, v.y, v.z) * inv_n, vec3f(0.0));

  if ((params.flags & 2u) != 0u) {
    let cw = u32(params.far_info.x);
    let ch = u32(params.far_info.y);
    let step_px = max(1.0, params.far_info.z);
    let fx = clamp((f32(x) + 0.5) / step_px - 0.5, 0.0, f32(cw - 1u));
    let fy = clamp((f32(y) + 0.5) / step_px - 0.5, 0.0, f32(ch - 1u));
    let x0 = u32(floor(fx));
    let y0 = u32(floor(fy));
    let x1 = min(cw - 1u, x0 + 1u);
    let y1 = min(ch - 1u, y0 + 1u);
    let tx = fx - f32(x0);
    let ty = fy - f32(y0);
    let c00 = src_b[y0 * cw + x0].rgb;
    let c10 = src_b[y0 * cw + x1].rgb;
    let c01 = src_b[y1 * cw + x0].rgb;
    let c11 = src_b[y1 * cw + x1].rgb;
    let far_rgb = mix(mix(c00, c10, tx), mix(c01, c11, tx), ty);
    rgb += max(far_rgb, vec3f(0.0)) * params.far_info.w;
  }

  dst_out[y * params.img_stride + x] = vec4f(rgb, 1.0);
}

@compute @workgroup_size(8, 8)
fn fft_downsample(@builtin(global_invocation_id) gid: vec3u) {
  let cx = gid.x;
  let cy = gid.y;
  let cw = u32(params.far_info.x);
  let ch = u32(params.far_info.y);
  if (cx >= cw || cy >= ch) { return; }

  let step_px = max(1u, u32(params.far_info.z));
  let iw = params.img_size.x;
  let ih = params.img_size.y;
  let x0 = cx * step_px;
  let y0 = cy * step_px;
  let x1 = min(iw, x0 + step_px);
  let y1 = min(ih, y0 + step_px);

  var acc = vec3f(0.0);
  for (var y = y0; y < y1; y++) {
    let row = y * params.img_stride;
    for (var x = x0; x < x1; x++) {
      acc += max(src_a[row + x].rgb, vec3f(0.0));
    }
  }
  let inv_cell = 1.0 / f32(max(1u, (x1 - x0) * (y1 - y0)));
  dst_out[cy * cw + cx] = vec4f(acc * inv_cell, 1.0);
}
