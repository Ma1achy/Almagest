// source: shared typed storage layout with src/engine/render/volume/air/tables.wgsl.
use crate::{
    base::*,
    field::Scene,
    grid::Level,
};

const HEADER_WORDS: usize = 64;
const AIR_SUB_WORDS: usize = 16;
const SUN_WORDS: usize = 12;
const PHASE_WORDS: usize = 16;
const GROUND_WORDS: usize = 8;
const LEVEL_WORDS: usize = 16;
const DENSE_WORDS: usize = 20;

#[inline]
fn u32_word(v: usize) -> f32 {
    f32::from_bits(v as u32)
}

fn row(out: &mut Vec<f32>) -> usize {
    out.resize(out.len().next_multiple_of(4), 0.0);
    out.len()
}

fn rgb_pseudoinverse(m: &[B; 3]) -> [[f32; 3]; 4] {
    let mut a = [[0f32; 6]; 3];
    for i in 0..3 {
        for j in 0..3 {
            a[i][j] = (0..4).map(|b| m[i][b] * m[j][b]).sum();
        }
        a[i][3 + i] = 1.0;
    }
    for i in 0..3 {
        let diag = a[i][i];
        if diag.abs() < 1e-30 {
            return [[0.0; 3]; 4];
        }
        let inv = 1.0 / diag;
        for c in 0..6 {
            a[i][c] *= inv;
        }
        for r in 0..3 {
            if r != i {
                let k = a[r][i];
                for c in 0..6 {
                    a[r][c] -= k * a[i][c];
                }
            }
        }
    }
    let mut pinv = [[0f32; 3]; 4];
    for b in 0..4 {
        for c in 0..3 {
            pinv[b][c] = (0..3).map(|i| m[i][b] * a[i][3 + c]).sum();
        }
    }
    pinv
}

pub fn pack_scene(sc: &Scene, levels: &[Level]) -> Vec<f32> {
    let sky = &sc.sky;
    let mut out = vec![0.0f32; HEADER_WORDS];
    out[0] = sky.r;
    out[1] = sky.top;
    out[2] = u32_word(sky.k);
    if let Some(air) = &sky.solved {
        out[3] = u32_word(air.n);
        out[4] = u32_word(air.nc);
        out[5] = u32_word(air.nz);
        out[6] = u32_word(air.zn.len());
        out[7] = u32_word(air.ax.len());
        out[8] = u32_word(air.tz);
        out[9] = u32_word(air.tm);
        out[18] = u32_word(1);
        out[48..52].copy_from_slice(&air.refr);
        out[52..56].copy_from_slice(&air.lam);
    }
    out[10] = u32_word(sc.suns.len());
    out[11] = u32_word(sc.shells.len());
    out[12] = u32_word(usize::from(!levels.is_empty()));
    out[13] = u32_word(usize::from(sc.ground.is_some()));
    out[14] = u32_word(usize::from(sc.sea));
    out[15] = sc.waves;
    out[16] = u32_word(usize::from(sc.sea_dome.is_some()));
    out[17] = u32_word(sc.dense.len());
    out[19] = u32_word(usize::from(sky.bare.is_some()));
    out[20..24].copy_from_slice(&sky.albedo);
    out[24..28].copy_from_slice(&sc.night);
    out[28..32].copy_from_slice(&sky.mist);
    out[32..36].copy_from_slice(&sky.haze.fbar);
    for c in 0..3 {
        out[36 + c * 4..40 + c * 4].copy_from_slice(&sky.rgb[c]);
    }

    let off_suns = row(&mut out);
    out[56] = u32_word(off_suns);
    out.resize(off_suns + sc.suns.len() * SUN_WORDS, 0.0);
    for (i, sun) in sc.suns.iter().enumerate() {
        let base = off_suns + i * SUN_WORDS;
        out[base..base + 3].copy_from_slice(&sun.d);
        out[base + 3] = sun.radius_rad;
        out[base + 4..base + 8].copy_from_slice(&sun.e);
        if let Some(Some(plate)) = sc.plates.get(i) {
            let p_off = row(&mut out);
            out[base + 8] = u32_word(p_off);
            for b in plate.raw() {
                out.extend_from_slice(b);
            }
        }
    }

    if let Some(air) = &sky.solved {
        let off_air = row(&mut out);
        out[57] = u32_word(off_air);
        out.resize(off_air + AIR_SUB_WORDS, 0.0);

        let off_zn = row(&mut out);
        out[off_air] = u32_word(off_zn);
        out.extend_from_slice(&air.zn);

        let off_ax = row(&mut out);
        out[off_air + 1] = u32_word(off_ax);
        out.extend_from_slice(&air.ax);

        let off_emin = row(&mut out);
        out[off_air + 2] = u32_word(off_emin);
        out.extend_from_slice(&air.emin);

        let off_tsun = row(&mut out);
        out[off_air + 3] = u32_word(off_tsun);
        for v in &air.tsun {
            out.extend_from_slice(v);
        }

        if let Some(bare) = &sky.bare {
            let off_bemin = row(&mut out);
            out[off_air + 4] = u32_word(off_bemin);
            out.extend_from_slice(&bare.emin);

            let off_btsun = row(&mut out);
            out[off_air + 5] = u32_word(off_btsun);
            for v in &bare.tsun {
                out.extend_from_slice(v);
            }
        }

        let off_gd = row(&mut out);
        out[off_air + 6] = u32_word(off_gd);
        for v in &air.gd {
            out.extend_from_slice(v);
        }

        let off_harm = row(&mut out);
        out[off_air + 7] = u32_word(off_harm);
        for v in &air.a {
            out.extend_from_slice(v);
        }

        let off_scat_chi = row(&mut out);
        out[off_air + 8] = u32_word(off_scat_chi);
        for sc_i in &air.scat {
            for l in 0..=air.n {
                let w = (2 * l + 1) as f32;
                for x in 0..4 {
                    out.push(w * sc_i.chi[l][x] * sc_i.sca[x]);
                }
            }
        }

        let off_loc_ext = row(&mut out);
        out[off_air + 9] = u32_word(off_loc_ext);
        let nz = air.nz;
        let mut loc_peak = Vec::with_capacity(nz * 4);
        let mut loc_sca = Vec::with_capacity(nz * air.scat.len());
        for i in 0..nz {
            let u = i as f32 / (nz - 1) as f32;
            let loc = air.local(air.top as f32 * u * u);
            out.extend_from_slice(&loc.ext);
            loc_peak.extend_from_slice(&loc.peak);
            for c in 0..air.scat.len() {
                loc_sca.push(loc.sca[c]);
            }
        }

        let off_loc_peak = row(&mut out);
        out[off_air + 10] = u32_word(off_loc_peak);
        out.extend_from_slice(&loc_peak);

        let off_loc_sca = row(&mut out);
        out[off_air + 11] = u32_word(off_loc_sca);
        out.extend_from_slice(&loc_sca);

        let off_dens = row(&mut out);
        out[off_air + 12] = u32_word(off_dens);
        out.extend_from_slice(&air.dens);

        let off_hs = row(&mut out);
        out[off_air + 13] = u32_word(off_hs);
        let q = air.quality.max(1e-6);
        for &h in &air.hs {
            out.push(h / q);
        }

        let off_nodes = row(&mut out);
        out[off_air + 14] = u32_word(off_nodes);
        for node in &sky.nodes {
            out.extend_from_slice(&node.ext);
        }
        out.extend_from_slice(&sky.thick);
        for node in &sky.nodes {
            for c in 0..sky.k {
                out.extend_from_slice(&node.sca[c]);
            }
        }
    }

    let off_phases = row(&mut out);
    out[58] = u32_word(off_phases);
    out.resize(off_phases + sky.phase.len() * PHASE_WORDS, 0.0);
    for (idx, ph) in sky.phase.iter().enumerate() {
        let base = off_phases + idx * PHASE_WORDS;
        out[base..base + 4].copy_from_slice(&ph.omega);
        out[base + 4..base + 8].copy_from_slice(&ph.f);
        out[base + 8..base + 12].copy_from_slice(&ph.g);

        let p_off = row(&mut out);
        out[base + 12] = u32_word(p_off);
        for b in &ph.p {
            out.extend_from_slice(b);
        }
        if !ph.bent.is_empty() {
            let b_off = row(&mut out);
            out[base + 13] = u32_word(b_off);
            for b in &ph.bent {
                out.extend_from_slice(b);
            }
            let bl_off = row(&mut out);
            out[base + 14] = u32_word(bl_off);
            for b in &ph.bent_less {
                out.extend_from_slice(b);
            }
        }
        if idx < sky.k {
            let ht = &sky.haze.tables[idx];
            if !ht.is_empty() {
                let h_off = row(&mut out);
                out[base + 15] = u32_word(h_off);
                for b in ht {
                    out.extend_from_slice(b);
                }
            }
        }
    }

    if !sc.shells.is_empty() {
        let off_shells = row(&mut out);
        out[59] = u32_word(off_shells);
        let pinv = rgb_pseudoinverse(&sky.rgb);
        for row in &pinv {
            out.extend_from_slice(row);
        }
        for shell in &sc.shells {
            let modes = shell.modes();
            out.extend_from_slice(&[
                shell.z as f32, shell.lo as f32, shell.hi as f32, shell.up,
                shell.rgb[0], shell.rgb[1], shell.rgb[2], shell.gamma() as f32,
                shell.scale_km as f32, shell.alpha_t as f32, shell.beta_rho as f32, shell.delta_n as f32,
                u32_word(modes.len()), 0., 0., 0.,
            ]);
            for mode in modes {
                out.extend_from_slice(&mode.axis.map(|x| x as f32));
                out.extend_from_slice(&[
                    f32::from_bits(mode.seed), mode.horizontal_rad_km as f32, mode.vertical_rad_km as f32,
                    mode.packet_km as f32, mode.phase_rad as f32, mode.amplitude_km as f32,
                    mode.saturation_km as f32, 0., 0.,
                ]);
            }
        }
    }

    if let Some(g) = &sc.ground {
        let off_ground = row(&mut out);
        out[60] = u32_word(off_ground);
        out.resize(off_ground + GROUND_WORDS, 0.0);
        out[off_ground] = u32_word(g.nx);
        out[off_ground + 1] = g.cell;
        out[off_ground + 2] = g.half;
        out[off_ground + 3] = g.hi;
        out[off_ground + 4] = u32_word(g.nb);
        out[off_ground + 5] = u32_word(usize::from(!g.glow.is_empty()));
        out.extend_from_slice(&g.h);
        for c in &g.albedo {
            out.extend_from_slice(c);
        }
        out.extend_from_slice(g.top_blocks());
        if !g.glow.is_empty() {
            for c in &g.glow {
                out.extend_from_slice(c);
            }
        }
    }

    if let Some(lv) = levels.first() {
        let off_level = row(&mut out);
        out[61] = u32_word(off_level);
        out.resize(off_level + LEVEL_WORDS, 0.0);
        out[off_level] = u32_word(lv.n[0]);
        out[off_level + 1] = u32_word(lv.n[1]);
        out[off_level + 2] = u32_word(lv.n[2]);
        out[off_level + 3] = lv.cell;
        out[off_level + 4] = lv.cz;
        out[off_level + 5] = lv.lo[0];
        out[off_level + 6] = lv.lo[1];
        out[off_level + 7] = u32_word(lv.nu_count());
        out[off_level + 8..off_level + 11].copy_from_slice(&lv.s);

        let off_mom = row(&mut out);
        out[off_level + 11] = u32_word(off_mom);
        for m in &lv.mom {
            for z in 0..4 {
                out.extend_from_slice(&m[z]);
            }
        }

        let off_clear = row(&mut out);
        out[off_level + 12] = u32_word(off_clear);
        for m in &lv.clear {
            for z in 0..4 {
                out.extend_from_slice(&m[z]);
            }
        }

        let off_opt_s1 = row(&mut out);
        out[off_level + 13] = u32_word(off_opt_s1);
        for (cell, &sol) in lv.opt.iter().zip(lv.solid_flags().iter()) {
            out.push(if sol { -1.0 } else { cell.s[1] });
        }

        let off_tau = row(&mut out);
        out[off_level + 14] = u32_word(off_tau);
        for lamp_tau in &lv.tau {
            for t in lamp_tau {
                out.extend_from_slice(t);
            }
        }
    }

    if !sc.dense.is_empty() {
        let off_dense = row(&mut out);
        out[62] = u32_word(off_dense);
        out.resize(off_dense + sc.dense.len() * DENSE_WORDS, 0.0);
        for (i, d) in sc.dense.iter().enumerate() {
            let base = off_dense + i * DENSE_WORDS;
            out[base] = u32_word(d.kind);
            out[base + 1..base + 4].copy_from_slice(&d.lo);
            out[base + 4..base + 7].copy_from_slice(&d.size);
            out[base + 7] = u32_word(d.n[0]);
            out[base + 8] = u32_word(d.n[1]);
            out[base + 9] = u32_word(d.n[2]);
            out[base + 10] = u32_word(usize::from(d.ground));
            out[base + 11] = d.z_lo;
            out[base + 12] = d.z_hi;
            let m = d.block_dims();
            out[base + 13] = u32_word(m[0]);
            out[base + 14] = u32_word(m[1]);
            out[base + 15] = u32_word(m[2]);

            let d_off = row(&mut out);
            out[base + 16] = u32_word(d_off);
            out.extend_from_slice(&d.d);

            let c_off = row(&mut out);
            out[base + 17] = u32_word(c_off);
            out.extend_from_slice(d.cap_blocks());
        }
    }

    if let Some(dome) = &sc.sea_dome {
        let off_dome = row(&mut out);
        out[63] = u32_word(off_dome);
        for b in dome.raw() {
            out.extend_from_slice(b);
        }
    }

    out.resize(out.len().next_multiple_of(4), 0.0);
    out
}
