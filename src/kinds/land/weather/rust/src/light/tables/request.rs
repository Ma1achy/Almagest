use super::{ready, Fault, TABLES};
use crate::{air::Opt, base::*, field::*, grid::*, look::Lit, truth::trace};
use std::cell::RefCell;

struct Field {
    scene: Scene,
    levels: Vec<Level>,
}

thread_local! {
    static FIELDS: RefCell<Vec<Field>> = const { RefCell::new(Vec::new()) };
    static WORDS: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn air_room(words: usize) -> *mut f32 {
    WORDS.with_borrow_mut(|v| {
        v.resize(words, 0.);
        v.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn air_ptr() -> *const f32 {
    WORDS.with_borrow(|v| v.as_ptr())
}

// source: planet-air solved four-band atmosphere and phase tables packed as vec4f records for the GPU volume march.
#[no_mangle]
pub extern "C" fn air_pack(index: usize) -> i32 {
    FIELDS.with_borrow(|fields| {
        let Some(field) = fields.get(index) else {
            return Fault::InvalidIndex as i32;
        };
        let sc = &field.scene;
        let sky = &sc.sky;
        let Some(solved) = &sky.solved else {
            return Fault::MissingInput as i32;
        };
        const N_NODES: usize = 128;
        const N_PHASE: usize = 512;
        const N_TZ: usize = 48;
        const N_TM: usize = 64;
        let n_zn = solved.zn.len();
        let n_ax = solved.ax.len();
        let nc = solved.nc;
        let n_order = solved.n;
        let k_scat = sky.k.min(2);
        let lamp_count = sc.suns.len().min(4);

        let mut out: Vec<f32> = Vec::new();
        let push4 = |v: &mut Vec<f32>, a: [f32; 4]| v.extend_from_slice(&a);
        let push_pad = |v: &mut Vec<f32>, src: &[f32]| {
            v.extend_from_slice(src);
            while v.len() % 4 != 0 {
                v.push(0.0);
            }
        };

        out.resize(12 * 4, 0.0);

        let off_lamps = out.len() / 4;
        for i in 0..4 {
            if i < lamp_count {
                let s = &sc.suns[i];
                push4(&mut out, [s.d[0], s.d[1], s.d[2], s.radius_rad]);
                push4(&mut out, s.e);
            } else {
                push4(&mut out, [0.0; 4]);
                push4(&mut out, [0.0; 4]);
            }
        }

        let off_phase_meta = out.len() / 4;
        let k0 = sky.k;
        for idx in [k0, (k0 + 1).min(sky.phase.len() - 1), (k0 + 3).min(sky.phase.len() - 1)] {
            let ph = &sky.phase[idx];
            push4(&mut out, ph.omega);
            push4(&mut out, ph.g);
            push4(&mut out, ph.f);
        }

        let off_scat_chi = out.len() / 4;
        for c in 0..2 {
            for l in 0..5 {
                if c < solved.scat.len() && l <= n_order {
                    let s = &solved.scat[c];
                    let w = (2 * l + 1) as f32;
                    push4(&mut out, bmap(|b| w * s.chi[l][b] * s.sca[b]));
                } else {
                    push4(&mut out, [0.0; 4]);
                }
            }
        }

        let off_nodes = out.len() / 4;
        let top_m = solved.top as f32;
        for i in 0..N_NODES {
            let u = i as f32 / (N_NODES - 1) as f32;
            let z_m = top_m * u * u * 0.999999;
            let z_km = z_m * 1e-3;
            let loc = solved.local(z_m);
            let node = sky.node(z_km);
            push4(&mut out, loc.ext);
            push4(&mut out, bk(node.sca[0], 1e-3));
            push4(&mut out, if k_scat >= 2 { bk(node.sca[1], 1e-3) } else { [0.0; 4] });
            push4(
                &mut out,
                [
                    loc.sca[0],
                    if k_scat >= 2 { loc.sca[1] } else { 0.0 },
                    sky.scale(z_km) * 1e3,
                    0.0,
                ],
            );
        }

        let off_emin = out.len() / 4;
        let mut emin_vals = [0.0f32; N_TZ];
        for i in 0..N_TZ {
            let u = i as f32 / (N_TZ - 1) as f32 * (solved.tz - 1) as f32;
            let k = (u as usize).min(solved.tz - 2);
            let f = u - k as f32;
            emin_vals[i] = solved.emin[k] + f * (solved.emin[k + 1] - solved.emin[k]);
        }
        push_pad(&mut out, &emin_vals);

        let off_tsun = out.len() / 4;
        let half_pi = std::f32::consts::FRAC_PI_2;
        for i in 0..N_TZ {
            let u = i as f64 / (N_TZ - 1) as f64;
            let z_m = solved.top * u * u;
            let e0 = emin_vals[i] as f64;
            for j in 0..N_TM {
                let x = j as f64 / (N_TM - 1) as f64;
                let e = e0 + (half_pi as f64 - e0) * x * x;
                let v = solved.lit(z_m, e.sin());
                push4(&mut out, [v[0], v[1], v[2], v[3]]);
            }
        }

        let off_zn = out.len() / 4;
        push_pad(&mut out, &solved.zn);

        let off_ax = out.len() / 4;
        push_pad(&mut out, &solved.ax);

        let off_gd = out.len() / 4;
        for v in &solved.gd {
            push4(&mut out, *v);
        }

        let off_sh_a = out.len() / 4;
        for v in &solved.a {
            push4(&mut out, *v);
        }

        let off_phase = out.len() / 4;
        let air1_idx = if k_scat >= 2 { 1 } else { 0 };
        let drop_idx = k0;
        let ice_idx = (k0 + 1).min(sky.phase.len() - 1);
        let rain_idx = (k0 + 3).min(sky.phase.len() - 1);
        for (slot, idx) in [0usize, air1_idx, drop_idx, ice_idx, rain_idx].into_iter().enumerate() {
            let ph = &sky.phase[idx];
            for i in 0..N_PHASE {
                let u = i as f32 / (N_PHASE - 1) as f32;
                let cos_t = (PI * u * u).cos();
                let val = if slot == 1 && k_scat < 2 { [1.0; 4] } else { ph.at(cos_t) };
                push4(&mut out, val);
            }
        }

        let total_vec4s = out.len() / 4;
        let header: [[f32; 4]; 12] = [
            [solved.r as f32, top_m, k_scat as f32, n_order as f32],
            sky.albedo,
            sc.night,
            sky.rgb[0],
            sky.rgb[1],
            sky.rgb[2],
            solved.lam,
            [lamp_count as f32, N_NODES as f32, N_PHASE as f32, n_zn as f32],
            [n_ax as f32, N_TZ as f32, N_TM as f32, nc as f32],
            [off_nodes as f32, off_emin as f32, off_tsun as f32, off_zn as f32],
            [off_ax as f32, off_gd as f32, off_sh_a as f32, off_phase as f32],
            [off_scat_chi as f32, off_phase_meta as f32, off_lamps as f32, total_vec4s as f32],
        ];
        for (k, row) in header.iter().enumerate() {
            out[k * 4..k * 4 + 4].copy_from_slice(row);
        }

        let words_len = out.len();
        WORDS.with_borrow_mut(|v| {
            *v = out;
        });
        words_len as i32
    })
}

fn request(f: impl FnOnce(&mut Vec<f32>) -> Result<usize, Fault>) -> i32 {
    WORDS.with_borrow_mut(|words| {
        if !words.iter().all(|v| v.is_finite()) {
            return Fault::InvalidRecord as i32;
        }
        f(words).map_or_else(|fault| fault as i32, |n| n as i32)
    })
}

#[no_mangle]
pub extern "C" fn air_open(nodes: usize, angles: usize, order: usize) -> i32 {
    request(|words| {
        ready()?;
        if !(6..=40).contains(&nodes)
            || !(2..=8).contains(&angles)
            || !matches!(order, 2 | 4)
            || words.len() < 8
            || !(words.len() % 8 == 0 || words.len() % 8 == 4)
        {
            return Err(Fault::InvalidRecord);
        }
        let lamp_words = words.len() - (words.len() % 8);
        let night = if words.len() % 8 == 4 {
            let tail = &words[lamp_words..];
            if tail.iter().any(|v| *v < 0.) {
                return Err(Fault::InvalidRecord);
            }
            [tail[0], tail[1], tail[2], tail[3]]
        } else {
            B0
        };
        let mut suns = vec![];
        for beam in words[..lamp_words].chunks_exact(8) {
            let d = [beam[0], beam[1], beam[2]];
            if dot(d, d) == 0. || beam[3] < 0. || beam[4..].iter().any(|v| *v < 0.) {
                return Err(Fault::InvalidRecord);
            }
            suns.push(Sun {
                d: unit(d),
                radius_rad: beam[3],
                e: bmap(|b| beam[4 + b]),
            });
        }
        // source: planet-air section 4, delta-M peak and near-star extinction
        let opt = Opt {
            nodes_mu: nodes,
            ups: angles,
            around: angles,
            order,
            bend: true,
            delta: if order == 2 { 0.5 } else { 1. },
            beta: 0.7,
            quality: 0.6,
        };
        let sky = Sky::from_tables("", TABLES[0], "drop", opt);
        let solved = sky.solved.as_ref().ok_or(Fault::MissingInput)?;
        if !solved.residual.is_finite() || solved.sweeps > 161 {
            return Err(Fault::InvalidRecord);
        }
        words[0] = solved.sweeps as f32;
        words[1] = solved.residual as f32;
        let oxygen = solved.oxygen_cd_m2;
        let mut scene = Scene::new(sky, suns[0].d);
        if oxygen > 0. {
            // source: planet-air.md section 13, five airglow shells scaled with O(1S) strength
            let scale = oxygen / crate::glow::EARTH[0].up;
            for shell in crate::glow::EARTH {
                scene.shells.push(crate::glow::Shell {
                    up: shell.up * scale,
                    ..shell
                });
            }
        }
        scene.suns = suns;
        scene.night = night;
        Ok(FIELDS.with_borrow_mut(|fields| {
            fields.push(Field {
                scene,
                levels: vec![],
            });
            fields.len() - 1
        }))
    })
}

#[no_mangle]
pub extern "C" fn air_cells(
    index: usize,
    width: usize,
    height: usize,
    cell_m: f32,
    layer_m: f32,
    sea: bool,
) -> i32 {
    request(|words| {
        FIELDS.with_borrow_mut(|fields| {
            let field = fields.get_mut(index).ok_or(Fault::InvalidIndex)?;
            let plane = width.checked_mul(width).ok_or(Fault::InvalidRecord)?;
            if width < 2
                || height < 2
                || !(cell_m > 0. && layer_m > 0. && (cell_m + layer_m).is_finite())
                || height
                    .checked_mul(KINDS)
                    .and_then(|n| n.checked_add(1))
                    .and_then(|n| n.checked_mul(plane))
                    != Some(words.len())
            {
                return Err(Fault::InvalidRecord);
            }
            let (floor_m, medium) = words.split_at(plane);
            let min_floor_m = if sea {
                0.0f32
            } else {
                floor_m.iter().copied().fold(0.0f32, f32::min)
            };
            let cell = cell_m * 1e-3;
            let layer = layer_m * 1e-3;
            let half = cell * width as f32 * 0.5;
            let sc = &mut field.scene;
            let mut dense = vec![];
            for (kind, data) in medium.chunks_exact(plane * height).enumerate() {
                if data.iter().any(|v| *v < 0.) {
                    return Err(Fault::InvalidRecord);
                }
                if data.iter().all(|v| *v == 0.) {
                    continue;
                }
                if (kind == ICE && !has(TABLES[2])) || (kind == RAIN && !has(TABLES[3])) {
                    return Err(Fault::MissingInput);
                }
                dense.push(Dense::of(
                    kind,
                    [-half, -half, 0.],
                    [cell, cell, layer],
                    [width, width, height],
                    true,
                    data.to_vec(),
                ));
            }
            sc.sea = sea;
            sc.sea_dome = None;
            sc.ground = Some(Ground::new(
                width,
                half,
                floor_m.iter().map(|v| (v - min_floor_m).max(0.0) * 1e-3).collect(),
                vec![sc.sky.albedo; plane],
            ));
            sc.dense = dense;
            let plan = Plan {
                n: [width, width, height],
                cell,
                flat: layer / cell,
                at: [0.; 2],
                goes_on: false,
            };
            let mut level = Level::build(sc, plan, None, false);
            // source: whole-weather lamp.rs, diffuse sweep relative tolerance and cycle limit
            level.settle(None, 0.0007, 60);
            words[0] = level.sweeps as f32;
            words[1] = level.change;
            field.levels = vec![level];
            if sea {
                let lit = Lit {
                    sc: &field.scene,
                    levels: &field.levels,
                    fine: 1.,
                    near: 3,
                    dense: true,
                    count: None,
                    disc: false,
                };
                let dome = crate::look::SkyDome::build(&lit);
                field.scene.sea_dome = Some(Box::new(dome));
            }
            Ok(0)
        })
    })
}

#[no_mangle]
pub extern "C" fn air_rays(
    index: usize,
    height_m: f32,
    pixel_rad: f32,
    disc: bool,
    paths: usize,
    seed: u32,
) -> i32 {
    request(|words| {
        FIELDS.with_borrow(|fields| {
            let field = fields.get(index).ok_or(Fault::InvalidIndex)?;
            if words.len() % 8 != 0 || !height_m.is_finite() || !(pixel_rad > 0. && pixel_rad.is_finite()) {
                return Err(Fault::InvalidRecord);
            }
            let sc = &field.scene;
            // source: whole-weather lamp.rs, three near samples before the shadow lookup
            let lit = Lit {
                sc,
                levels: &field.levels,
                fine: 1.,
                near: 3,
                dense: true,
                count: None,
                disc,
            };
            let eye = [0., 0., sc.floor([0., 0., 0.]) + height_m * 1e-3];
            for row in words.chunks_exact_mut(8) {
                let d = [row[0], row[1], row[2]];
                if dot(d, d) == 0. {
                    return Err(Fault::InvalidRecord);
                }
                let d = unit(d);
                let (light, through) = lit.ray(eye, d, pixel_rad, 0.5, 0);
                row[..4].copy_from_slice(&light);
                if paths > 0 {
                    let mut mean = B0;
                    for path in 0..paths {
                        let mut rng = Rng::new(path as u64, seed as u64);
                        badd(
                            &mut mean,
                            trace::radiance(sc, eye, d, &mut rng)?,
                            1. / paths as f32,
                        );
                    }
                    row[4..].copy_from_slice(&mean);
                } else {
                    row[4..].copy_from_slice(&through);
                }
            }
            if !words.iter().all(|v| v.is_finite()) {
                return Err(Fault::InvalidRecord);
            }
            Ok(0)
        })
    })
}

#[no_mangle]
pub extern "C" fn air_surface(index: usize, height_m: f32) -> i32 {
    request(|words| {
        FIELDS.with_borrow(|fields| {
            let field = fields.get(index).ok_or(Fault::InvalidIndex)?;
            if words.len() < 12 || !height_m.is_finite() || height_m < 0. {
                return Err(Fault::InvalidRecord);
            }
            let sc = &field.scene;
            let lit = Lit {
                sc,
                levels: &field.levels,
                fine: 1.,
                near: 3,
                dense: true,
                count: None,
                disc: false,
            };
            let p = [0., 0., sc.floor([0., 0., 0.]) + height_m * 1e-3];
            let (direct, diffuse) = lit.surface_light(p);
            words[0..4].copy_from_slice(&sc.sky.albedo);
            words[4..8].copy_from_slice(&direct);
            words[8..12].copy_from_slice(&diffuse);
            if !words[..12].iter().all(|v| v.is_finite()) {
                return Err(Fault::InvalidRecord);
            }
            Ok(0)
        })
    })
}

#[path = "../phase/ice.rs"]
mod ice;
#[no_mangle]
pub extern "C" fn air_ice(radius_rad: f32, samples: usize) -> i32 {
    request(|words| {
        if samples < 32
            || words.len() != 4 * (crate::phase::NT + 1)
            || !(radius_rad > 0. && radius_rad.is_finite())
            || words[..4].iter().any(|v| *v <= 0.)
        {
            return Err(Fault::InvalidRecord);
        }
        let data = ice::make(bmap(|i| words[i]), radius_rad, samples)?;
        words.copy_from_slice(&data);
        super::install(2, data)?;
        Ok(0)
    })
}
