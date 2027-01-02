#[path = "pack.rs"]
mod pack;
use super::{given, ready, Fault, KEPT, TABLES};
use crate::{air::{Air, Opt, Solving}, base::*, field::*, grid::*, look::Lit, truth::trace};
use std::cell::RefCell;

// source: Air::load, 96 heights by 256 sun heights
const FULL_ROWS: usize = 96;

struct Field {
    scene: Scene,
    levels: Vec<Level>,
}

struct Opening {
    solved: Air,
    work: Option<Solving>,
    kept: Option<crate::kept::Kept>,
    opt: Opt,
    suns: Vec<Sun>,
    night: B,
    plates: Vec<Option<crate::phase::ice::PlateTable>>,
}

thread_local! {
    static OPENING: RefCell<Option<Opening>> = const { RefCell::new(None) };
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

fn request(f: impl FnOnce(&mut Vec<f32>) -> Result<usize, Fault>) -> i32 {
    WORDS.with_borrow_mut(|words| {
        if !words.iter().all(|v| v.is_finite()) {
            return Fault::InvalidRecord as i32;
        }
        f(words).map_or_else(|fault| fault as i32, |n| n as i32)
    })
}

#[no_mangle]
pub extern "C" fn air_begin(nodes: usize, angles: usize, order: usize, rows: usize) -> i32 {
    request(|words| {
        ready()?;
        if !(6..=40).contains(&nodes)
            || !(2..=8).contains(&angles)
            || !matches!(order, 2 | 4)
            || !(12..=96).contains(&rows)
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
            // source: ESTIMATE, an air asked for with few nodes stands only until the whole one is there
            quality: 0.6,
            few_rays: nodes < 12,
        };
        let mut solved = Air::load(TABLES[0]);
        solved.across(rows);
        let kept = if has(TABLES[KEPT]) {
            solved.setup(&opt);
            let words = given(TABLES[KEPT]).ok_or(Fault::MissingInput)?;
            Some(crate::kept::restore(&mut solved, &words).ok_or(Fault::InvalidRecord)?)
        } else {
            None
        };
        let work = kept.is_none().then(|| Solving::begin(&mut solved, &opt));
        OPENING.set(Some(Opening { solved, work, kept, opt, suns, night, plates: vec![] }));
        Ok(0)
    })
}

#[no_mangle]
pub extern "C" fn air_step() -> i32 {
    OPENING.with_borrow_mut(|opening| {
        let Some(Opening { solved, work, suns, plates, .. }) = opening else {
            return Fault::MissingInput as i32;
        };
        if let Some(sweeps) = work {
            if sweeps.sweep(solved) {
                *work = None;
            }
        } else if has(TABLES[2]) && plates.len() < suns.len() {
            let s = &suns[plates.len()];
            plates.push((s.d[2] > 0.01).then(|| {
                crate::phase::ice::PlateTable::build(
                    solved.lam,
                    s.d[2].clamp(-1.0, 1.0).asin(),
                    s.radius_rad,
                    262_144,
                )
            }));
        } else {
            return 0;
        }
        1
    })
}

#[no_mangle]
pub extern "C" fn air_close() -> i32 {
    request(|words| {
        let Opening { solved, work: None, kept, opt, suns, night, plates } =
            OPENING.take().ok_or(Fault::MissingInput)?
        else {
            return Err(Fault::MissingInput);
        };
        if !solved.residual.is_finite() || solved.sweeps > 161 {
            return Err(Fault::InvalidRecord);
        }
        words[0] = solved.sweeps as f32;
        words[1] = solved.residual as f32;
        let oxygen = solved.oxygen_cd_m2;
        let mut scene = Scene::new(Sky::of_solved("", TABLES[0], "drop", opt, solved, kept), suns[0].d);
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
        scene.plates = plates;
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
pub extern "C" fn air_keep(index: usize) -> i32 {
    request(|words| {
        FIELDS.with_borrow(|fields| {
            let field = fields.get(index).ok_or(Fault::InvalidIndex)?;
            *words = crate::kept::keep(&field.scene.sky).ok_or(Fault::MissingInput)?;
            Ok(words.len())
        })
    })
}

#[no_mangle]
pub extern "C" fn air_open(nodes: usize, angles: usize, order: usize) -> i32 {
    let begun = air_begin(nodes, angles, order, FULL_ROWS);
    if begun < 0 {
        return begun;
    }
    while air_step() > 0 {}
    air_close()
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
                if kind == RAIN && !has(TABLES[3]) {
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

#[no_mangle]
pub extern "C" fn air_pack(index: usize) -> i32 {
    FIELDS.with_borrow(|fields| {
        let Some(field) = fields.get(index) else {
            return Fault::InvalidIndex as i32;
        };
        let data = pack::pack_scene(&field.scene, &field.levels);
        let len = data.len();
        WORDS.with_borrow_mut(|words| *words = data);
        len as i32
    })
}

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
        let data = crate::phase::ice::make(bmap(|i| words[i]), radius_rad, samples)?;
        words.copy_from_slice(&data);
        super::install(2, data)?;
        Ok(0)
    })
}
