import { plainWgsl, withWgslPart } from '../gpu/wgsl-modules';
import bounds from './shaders/closure-prims.wgsl?raw';

export function closureMarch(march: string, page: string, keepMarks = false): string {
  let code = withWgslPart(march, 'prim_lists', () => `  cl_gather = vec2u(0u);
  for (var k = 0u; k < s.n; k++) {
    let pr = cl_prim_range(s.sys[k], s.node[k]);
    cl_front[k] = vec2u(0u);
`);
  code = withWgslPart(code, 'prim_load', lines => {
    const body = lines
      .replace('let q = vt_prims_buf[pr.x + i];', 'let slot = cl_prim_at(pr, i);\n      let q = vt_prims_buf[slot];')
      .replaceAll('pr.x + i', 'slot');
    return body.replace('// #count prim_met\n', '// #count prim_met\n      if (!cl_meets(k, slot, kind, q, sys, s, ol, dl, ray, lw)) { continue; }\n');
  });
  code = withWgslPart(code, 'gather_list', () => '  let pr = cl_gather;\n');
  code = withWgslPart(code, 'gather_load', () => '    let slot = cl_prim_at(pr, i);\n    let q = vt_prims_buf[slot];\n');
  code = withWgslPart(code, 'front_list', () => '    let pr = cl_front[k];\n');
  code = withWgslPart(code, 'front_load', () => '      let slot = cl_prim_at(pr, i);\n      let q = vt_prims_buf[slot];\n');
  code = withWgslPart(code, 'march_gamer', () => `    if ((mask & VT_GAMER) != 0u && vt_noise > 0.0 &&
        (cl_nh > 0u || cl_wisp_glows > 0u || cav.blend > 0.0 || kd > 0.0 || halo_c1 > 0.0 || k + 1u < s_n ||
         (gd.a.x + gd.a.y + gd.a.z + gd.a.w + gd.clumped + select(0.0, gd.young + gd.dig, (mask & VT_NEB) != 0u)) > 0.0)) {
      fine = max(fpl, hii_fine);
      let mid = gk.p.z - d;
      if (cav.blend <= 0.0 && cl_nh == 0u) {
        let one = vt_dust_drawn(vt_sys_row, dust_point(at + gk.by, mid), fine, dust_point(at, mid), gk.inner, gk.stretch);
        vt_drawn = vec2f(one.x, vt_noise);
        phi = mix(vec2f(1.0), one, vt_noise);
        vt_phi = phi.x;
        vt_phi_fp = fine * mix(1.0, gk.stretch, select(1.0, gamer_resolve(gk.inner * GK_INNER / fine), gk.inner > 0.0));
      } else {
        let pair = dust_pair_drawn(dust_point(at + gk.by, mid), vec2f(fine, max(fine, select(hii_fp, cav.wall, cav.blend > 0.0))),
          dust_point(at, mid), gk.inner, gk.stretch);
        vt_lag = dust_lag * vt_noise;
        vt_drawn = vec2f(pair.x, vt_noise);
        phi = mix(vec2f(1.0), pair.xz, vt_noise);
        detail = mix(vec2f(1.0), pair.xz / max(vec2f(1e-3), pair.yw), vt_noise);
        vt_phi = phi.x;
        vt_phi_wide = mix(1.0, pair.y, vt_noise);
        vt_phi_fp = fine * mix(1.0, gk.stretch, select(1.0, gamer_resolve(gk.inner * GK_INNER / fine), gk.inner > 0.0));
      }
    }
`);
  code = withWgslPart(code, 'march_nh', lines => `${lines}        cl_span_begin(nh, &mhits);\n`);
  code = withWgslPart(code, 'span_fast', lines => `${lines}        if (np == 0u && nh == 0u && gk_n == 0u && mhits.glows == 0u && mhits.nebs == 0u) {
          if (cl_try_blocks(span, ray, eye, dir, d_len, k_hi, dust_on, stars_on, &steps)) {
            continue;
          }
        }
`);
  code = withWgslPart(code, 'march_end', lines => `    cl_march_end();\n${lines}`);
  const full = `${code}\n${bounds}\n${page}`;
  return keepMarks ? full : plainWgsl(full);
}
