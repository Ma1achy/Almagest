// source: cloud/planet-clouds-4 clouds.rs, grow.rs. Distances in km, speed in m/s and time in hours.
use super::{blend, families, sources, streak, warp_};
use crate::{
    field::Cloud,
    grow::{Feet, Seed, Vox},
    kinds::Storm,
    math::{mix, smooth},
    noise::{noise, sc},
    shapes::{Roof, Stuff},
    weather::{add, dot, frame, unit, V},
};

#[derive(Default)]
pub struct Nursery(Vec<(Seed, f64, f64, usize, Vox)>);

pub struct Air {
    pub world_km: f32,
    pub base: f32,
    pub top: f32,
    pub radius: f32,
    pub cover: f32,
    pub street: f32,
    pub drift: [f32; 2],
    pub shear: [f32; 2],
    pub freeze: f32,
    pub frozen: f32,
    pub storm: Option<Storm>,
}

fn followers(s: Seed, radius_km: f64) -> Vec<Seed> {
    let mut seeds = Vec::new();
    if s.kind == 1 {
        let (e, n) = frame(s.d);
        let [sx, sy] = s.wind;
        let rc = s.rad / 0.82;
        let height = s.base + s.top;
        let count = families::STORMS.iter().find(|family| rc >= family.2)
            .unwrap_or(&families::STORMS[2]).3;
        for i in 1..=count {
            let (id, x, y, width, peak) = families::follower(s.id, i, rc, height);
            if peak <= s.base { continue; }
            let offset = add(sc(e, (x * sx + y * sy) as f64), n, (x * sy - y * sx) as f64);
            seeds.push(Seed {
                d: unit(add(s.d, offset, 1.0 / radius_km)), rad: width * 0.95, top: peak - s.base, kind: 2, id,
                life: 0.48 + 0.24 * (id >> 9 & 255) as f32 / 255.0, ..s
            });
        }
    }
    seeds
}

pub struct PuffCluster {
    pub center: [f32; 3],
    pub radius: f32,
    pub puff_first: u32,
    pub puff_count: u32,
    pub carve_km: f32,
    pub flags: u32,
}

pub struct PackedPuff {
    pub pos: [f32; 3],
    pub radius: f32,
    pub squash: f32,
    pub dry: f32,
    pub base: f32,
    pub ext_scale: f32,
}

pub struct PackedRoof {
    pub center: [f32; 2],
    pub base: f32,
    pub top: f32,
    pub wide: f32,
    pub reach: f32,
    pub roof_share: f32,
    pub lean: [f32; 2],
    pub dir: [f32; 2],
    pub rain_mm_h: f32,
    pub pouches: f32,
    pub stop: f32,
    pub seed: u32,
    pub freeze: f32,
}

pub struct PackedPuffs {
    pub clusters: Vec<PuffCluster>,
    pub puffs: Vec<PackedPuff>,
    pub roofs: Vec<PackedRoof>,
}

fn push_clustered(
    raw: &[crate::grow::Puff],
    ox: f32,
    oy: f32,
    ext_scale: f32,
    carve_km: f32,
    flags: u32,
    bucket_km: f32,
    out_clusters: &mut Vec<PuffCluster>,
    out_puffs: &mut Vec<PackedPuff>,
) {
    if raw.is_empty() { return; }
    let margin = if (flags & 1) != 0 { 0.42 } else { 0.28 };
    if raw.len() <= 24 || bucket_km <= 0.0 {
        let first = out_puffs.len() as u32;
        let mut lo = [f32::INFINITY; 3];
        let mut hi = [f32::NEG_INFINITY; 3];
        for p in raw {
            let q = [p.p[0] + ox, p.p[1] + oy, p.p[2]];
            let rx = p.r + margin;
            let rz = p.r * p.q + margin;
            lo[0] = lo[0].min(q[0] - rx); hi[0] = hi[0].max(q[0] + rx);
            lo[1] = lo[1].min(q[1] - rx); hi[1] = hi[1].max(q[1] + rx);
            lo[2] = lo[2].min(q[2] - rz); hi[2] = hi[2].max(q[2] + rz);
            out_puffs.push(PackedPuff { pos: q, radius: p.r, squash: p.q, dry: p.dry, base: p.base, ext_scale });
        }
        let c = [0.5 * (lo[0] + hi[0]), 0.5 * (lo[1] + hi[1]), 0.5 * (lo[2] + hi[2])];
        let mut rad = 0.0f32;
        for p in &out_puffs[first as usize..] {
            let d = ((p.pos[0] - c[0]).powi(2) + (p.pos[1] - c[1]).powi(2) + (p.pos[2] - c[2]).powi(2)).sqrt()
                + p.radius * p.squash.max(1.0) + margin;
            rad = rad.max(d);
        }
        out_clusters.push(PuffCluster {
            center: c, radius: rad, puff_first: first, puff_count: raw.len() as u32, carve_km, flags,
        });
        return;
    }
    let mut bins: Vec<([i32; 3], Vec<crate::grow::Puff>)> = Vec::new();
    for &p in raw {
        let key = [
            ((p.p[0] + ox) / bucket_km).floor() as i32,
            ((p.p[1] + oy) / bucket_km).floor() as i32,
            (p.p[2] / bucket_km).floor() as i32,
        ];
        if let Some(entry) = bins.iter_mut().find(|(k, _)| *k == key) {
            entry.1.push(p);
        } else {
            bins.push((key, vec![p]));
        }
    }
    for (_, group) in bins {
        push_clustered(&group, ox, oy, ext_scale, carve_km, flags, 0.0, out_clusters, out_puffs);
    }
}

pub fn collect_puffs(
    air: Air,
    centre: V,
    half_km: f32,
    foot_km: f32,
    age: f64,
    key: u32,
    max_puffs: usize,
) -> PackedPuffs {
    let r = air.world_km as f64;
    let up = unit(centre);
    let p = sc(up, r);
    let (e, n) = frame(up);
    let depth = air.top - air.base;
    let [u, v] = air.shear;
    let shear = u.hypot(v);
    let [east, north] = air.drift;
    let speed = east.hypot(north);
    let wind = if shear > 0.0 { [u / shear, v / shear] }
        else if speed > 0.0 { [east / speed, north / speed] } else { [1.0, 0.0] };
    let base_seed = Seed {
        d: up, base: air.base, rad: air.radius, top: depth, life: 0.5, wind, id: key,
        lean: [0.0; 2], stop: 0.0, kind: 0,
        feet: Feet { n: 11, out: 0.92, least: 0.20, vary: 0.26 },
    };
    let mut out = PackedPuffs { clusters: Vec::new(), puffs: Vec::new(), roofs: Vec::new() };
    let xy_of = |d: V| -> (f32, f32) {
        let (x, y, z) = (dot(d, e), dot(d, n), dot(d, up));
        let s = (x * x + y * y).sqrt();
        let k = if s < 1e-9 { r } else { s.atan2(z) / s * r };
        ((x * k) as f32, (y * k) as f32)
    };
    if let Some(mut s) = air.storm {
        let tower_rad = (air.radius * 1.65).min(depth * 0.42).max(air.radius);
        let size = (46.0 * (tower_rad / 2.8).clamp(0.45, 2.8)).max(tower_rad * 11.0) as f64;
        s.lean = air.shear.map(|x| (x * 0.010).clamp(-0.35, 0.35));
        let stop = (tower_rad * 1.75 / (0.7 + (shear / 20.0).min(1.4))).min(depth * 0.52);
        s.wide = tower_rad;
        s.reach = s.reach.min(size as f32 * 1.5);
        let reach = (half_km + s.reach + 4.0 * tower_rad) as f64;
        let mut candidates: Vec<(f32, f32, f32, V, u32)> = Vec::new();
        sources(p, r, size, key, reach / size, |_delta, d, id| {
            let (ox, oy) = xy_of(d);
            let dist = ox.hypot(oy);
            if dist > half_km + s.reach + 4.0 * tower_rad { return; }
            candidates.push((dist, ox, oy, d, id));
        });
        candidates.sort_by(|a, b| a.0.total_cmp(&b.0));
        for (dist, ox, oy, d, id) in candidates {
            let (_, phase) = families::birth(id, age, 2.6);
            let life = 0.46 + 0.36 * (std::f32::consts::PI * phase).sin();
            let roof_share = s.roof * smooth(0.45, 0.68, life);
            out.roofs.push(PackedRoof {
                center: [ox, oy], base: s.base, top: s.top, wide: s.wide, reach: s.reach,
                roof_share, lean: s.lean, dir: wind, rain_mm_h: s.rain, pouches: s.pouches,
                stop, seed: id & 0xffff, freeze: air.freeze,
            });
            if dist > half_km + 5.5 * tower_rad { continue; }
            let core = Seed { d, id, life, lean: s.lean, kind: 1, rad: tower_rad * 0.85, stop, ..base_seed };
            let remaining = max_puffs.saturating_sub(out.puffs.len());
            if remaining > 16 {
                let min_r = (foot_km * 1.1).max(0.11);
                let core_puffs = crate::grow::grow_puffs(&core, age, min_r, remaining.min(3500));
                push_clustered(&core_puffs, ox, oy, 1.0, 0.095, 1, 1.6, &mut out.clusters, &mut out.puffs);
            }
            for sub in followers(core, r) {
                let (fx, fy) = xy_of(sub.d);
                if fx.hypot(fy) > half_km + 2.5 * sub.rad { continue; }
                let left = max_puffs.saturating_sub(out.puffs.len());
                if left < 12 { break; }
                let min_r = (foot_km * 1.2).max(0.10);
                let sub_puffs = crate::grow::grow_puffs(&sub, age, min_r, left.min(450));
                push_clustered(&sub_puffs, fx, fy, 1.0, 0.085, 1, 1.6, &mut out.clusters, &mut out.puffs);
            }
        }
    } else {
        let scale_world = (air.radius / 0.85).clamp(0.25, 4.0) as f64;
        let clump = noise(sc(p, 1.0 / (28.0 * scale_world)), key.wrapping_add(401));
        let cluster = smooth(-0.60, 0.65, clump);
        let cu_base = (air.cover * 1.75 * (0.40 + 1.15 * cluster)).min(2.6);
        let lean = air.shear.map(|x| (x * 0.022).clamp(-0.7, 0.7));
        let mut crowd = 0.0f32;
        struct HeapCand { dist: f32, ox: f32, oy: f32, fed: f32, budget: usize, min_r: f32, seed: Seed }
        let mut candidates: Vec<HeapCand> = Vec::new();
        for (i, (base_size, share, period)) in families::heaps(0.35 + 0.65 * cluster).into_iter().enumerate() {
            let size = base_size * scale_world;
            if foot_km > size as f32 * 0.24 { continue; }
            let mut near = crowd;
            let reach = (half_km as f64 + size * 0.72) / size;
            sources(p, r, size, key.wrapping_add(13 * i as u32), reach, |_delta, d, h| {
                let (ox, oy) = xy_of(d);
                let (id, life) = families::birth(h, age, period);
                let mut supply = cu_base * share * 2.4;
                if i > 0 { supply *= 0.40 + 1.9 * crowd; }
                if air.street > 0.0 && speed > 0.0 {
                    let (de, dn) = frame(d);
                    let along = add(sc(de, (east / speed) as f64), dn, (north / speed) as f64);
                    let q = warp_(sc(d, r), 2.0, 26.0, 44);
                    let rows = 1.49 * streak(q, along, 6.0, 11.0, 1.0, 0.30, 45u32.wrapping_add(key));
                    supply *= (0.75 * rows * air.street).exp().min(3.4);
                }
                let fed = families::supply(id, supply.min(0.95));
                if fed <= 0.0 { return; }
                let width = families::width(size, id);
                let radius = (width * 1.15).min(air.radius * 2.0);
                let dist = ox.hypot(oy);
                if dist > half_km + 2.0 * radius { return; }
                near = near.max(fed);
                let ratio = (radius / (air.radius * 1.35).max(0.1)).powf(0.72).clamp(0.22, 1.10);
                let top = (depth * ratio * families::height(id)).clamp(0.14 * depth, depth);
                let heap = Seed { d, id, life, base: air.base, top, rad: radius, lean, wind: [0.0; 2], ..base_seed };
                let budget = if radius > 0.7 { 48 } else if radius > 0.35 { 26 } else { 14 };
                let min_r = (foot_km * 1.1).max(radius * 0.12);
                candidates.push(HeapCand { dist, ox, oy, fed, budget, min_r, seed: heap });
            });
            crowd = near;
        }
        candidates.sort_by(|a, b| a.dist.total_cmp(&b.dist));
        let mut all_heap_puffs: Vec<(crate::grow::Puff, f32)> = Vec::new();
        for c in candidates {
            let left = max_puffs.saturating_sub(out.puffs.len() + all_heap_puffs.len());
            if left < 6 { break; }
            let heap_puffs = crate::grow::grow_puffs(&c.seed, age, c.min_r, left.min(c.budget));
            for mut p in heap_puffs {
                p.p[0] += c.ox;
                p.p[1] += c.oy;
                all_heap_puffs.push((p, c.fed));
            }
        }
        let bin_km = 2.2f32;
        let margin = 0.28f32;
        let mut bins: Vec<((i32, i32), Vec<(crate::grow::Puff, f32)>)> = Vec::new();
        for item in all_heap_puffs {
            let key = ((item.0.p[0] / bin_km).floor() as i32, (item.0.p[1] / bin_km).floor() as i32);
            if let Some(slot) = bins.iter_mut().find(|(k, _)| *k == key) {
                slot.1.push(item);
            } else {
                bins.push((key, vec![item]));
            }
        }
        for (_, group) in bins {
            for chunk in group.chunks(28) {
                let first = out.puffs.len() as u32;
                let mut lo = [f32::INFINITY; 3];
                let mut hi = [f32::NEG_INFINITY; 3];
                for (p, fed) in chunk {
                    let rx = p.r + margin;
                    let rz = p.r * p.q + margin;
                    lo[0] = lo[0].min(p.p[0] - rx); hi[0] = hi[0].max(p.p[0] + rx);
                    lo[1] = lo[1].min(p.p[1] - rx); hi[1] = hi[1].max(p.p[1] + rx);
                    lo[2] = lo[2].min(p.p[2] - rz); hi[2] = hi[2].max(p.p[2] + rz);
                    out.puffs.push(PackedPuff {
                        pos: p.p, radius: p.r, squash: p.q, dry: p.dry, base: p.base, ext_scale: *fed,
                    });
                }
                let c = [0.5 * (lo[0] + hi[0]), 0.5 * (lo[1] + hi[1]), 0.5 * (lo[2] + hi[2])];
                let mut rad = 0.0f32;
                for p in &out.puffs[first as usize..] {
                    let d = ((p.pos[0] - c[0]).powi(2) + (p.pos[1] - c[1]).powi(2) + (p.pos[2] - c[2]).powi(2)).sqrt()
                        + p.radius * p.squash.max(1.0) + margin;
                    rad = rad.max(d);
                }
                out.clusters.push(PuffCluster {
                    center: c,
                    radius: rad,
                    puff_first: first,
                    puff_count: chunk.len() as u32,
                    carve_km: 0.042,
                    flags: 0,
                });
            }
        }
    }
    out
}

impl Nursery {
    fn grown(&mut self, seed: Seed, r: f64, age: f64, half: f64, nx: usize) -> &Vox {
        let top = (seed.top + seed.base + seed.rad) as f64;
        let half = half.max(top * 0.42);
        if let Some(i) = self.0.iter().position(|(s, t, h, n, v)| {
            s.id == seed.id && s.kind == seed.kind && *t == age && *h == half && *n == nx && v.r == r && *s == seed
        }) {
            let last = self.0.len() - 1;
            if i != last {
                let entry = self.0.remove(i);
                self.0.push(entry);
            }
            return &self.0[last].4;
        }
        let vox = Vox::build(seed.d, r, half, nx, top, &[seed], age);
        // source: LRU cache across five size families and flanking towers in one camera view.
        if self.0.len() >= 256 { self.0.remove(0); }
        self.0.push((seed, age, half, nx, vox));
        &self.0[self.0.len() - 1].4
    }

    pub fn sample(&mut self, air: Air, p: V, z: f32, foot: f32, age: f64, key: u32) -> Stuff {
        let r = air.world_km as f64;
        let up = unit(p);
        let p = sc(up, r);
        let (e, n) = frame(up);
        let depth = air.top - air.base;
        let [u, v] = air.shear;
        let shear = u.hypot(v);
        let [east, north] = air.drift;
        let speed = east.hypot(north);
        let wind = if shear > 0.0 { [u / shear, v / shear] }
            else if speed > 0.0 { [east / speed, north / speed] } else { [1.0, 0.0] };
        let mut amount = [0.0; 4];
        let ice = if air.frozen > air.freeze { smooth(air.freeze, air.frozen, z) }
            else { u8::from(z >= air.freeze) as f32 };
        let point = sc(up, r + z as f64);
        let seed = Seed {
            d: up, base: air.base, rad: air.radius, top: depth, life: 0.5, wind, id: key,
            lean: [0.0; 2], stop: 0.0, kind: 0,
            feet: Feet { n: 11, out: 0.92, least: 0.20, vary: 0.26 },
        };
        let mut wet = 0.0f32;
        if let Some(mut s) = air.storm {
            // source: cloud/planet-clouds-4 families::STORMS, tower envelope ~1.65x central updraught radius.
            let tower_rad = (air.radius * 1.65).min(depth * 0.42).max(air.radius);
            let size = (46.0 * (tower_rad / 2.8).clamp(0.45, 2.8)).max(tower_rad * 11.0) as f64;
            s.lean = air.shear.map(|x| (x * 0.010).clamp(-0.35, 0.35));
            s.dir = wind[0].atan2(wind[1]).to_degrees();
            let lean_mag = s.lean[0].hypot(s.lean[1]);
            // source: cloud/planet-clouds-4 clouds.rs, match collar upwind stagnation to anvil rim.
            let stop = (tower_rad * 1.75 / (0.7 + (shear / 20.0).min(1.4))).min(depth * 0.52);
            let core_half = (2.15 * tower_rad + depth * lean_mag).max(1.45 * stop);
            let chain_half = 5.4 * tower_rad + depth * lean_mag;
            s.wide = tower_rad;
            s.reach = s.reach.min(size as f32 * 1.5);
            let in_anvil = s.roof > 0.05 && z > (s.top - 0.5 - 5.5_f32.min(0.55 * depth)) && z < s.top + 1.6;
            let reach = if in_anvil { chain_half.max(s.reach + 2.4 * tower_rad) } else { chain_half };
            let vis = 1.0 - smooth(0.18, 0.45, foot / size as f32);
            if vis < 1.0 && z > air.base && z < air.top {
                let x = (z - air.base) / depth.max(0.1);
                let prof = 6.0 * x * (1.0 - x);
                let tau = blend(140.0 * s.on.clamp(0.1, 1.0), air.cover);
                wet += (1.0 - vis) * (tau / depth.max(0.2)) * prof;
            }
            if vis > 0.0 {
                sources(p, r, size, key, reach as f64 / size, |delta, d, id| {
                    let q = [dot(delta, e) as f32, dot(delta, n) as f32, z];
                    let al = q[0] * wind[0] + q[1] * wind[1];
                    let d2 = dot(delta, delta);
                    if d2 > (chain_half as f64).powi(2) && al < -2.8 * s.wide { return; }
                    let (_, phase) = families::birth(id, age, 2.6);
                    let life = 0.46 + 0.36 * (std::f32::consts::PI * phase).sin();
                    let mut local_s = s;
                    local_s.roof *= smooth(0.45, 0.68, life);
                    let roof = Roof { s: local_s, at: [0.0; 2], age: age as f32, key: id & 0xffff };
                    let (parts, _) = roof.at(q, foot);
                    // source: cloud/planet-clouds-4 clouds.rs, grown knuckled collar replaces smooth upwind anvil.
                    let anvil_fade = smooth(0.10 * stop, 1.20 * stop, al);
                    amount[0] += vis * parts[0];
                    amount[1] += vis * parts[1] * anvil_fade;
                    amount[2] += vis * parts[2];
                    amount[3] += vis * parts[3];
                    if d2 > (chain_half as f64).powi(2) { return; }
                    let core = Seed {
                        d, id, life, lean: s.lean, kind: 1, rad: tower_rad * 0.85, stop, ..seed
                    };
                    if d2 <= (core_half as f64).powi(2) && z >= air.base * 0.35 && z <= air.top + tower_rad {
                        // source: lamp.rs, resolve thermals cleanly while matching requested footprint.
                        let target = (foot as f64 * 0.48).max(core_half as f64 / 38.0);
                        let nx = (((2.0 * core_half as f64 / target) as usize + 4) / 8 * 8).clamp(40, 72);
                        let vox = self.grown(core, r, age, core_half as f64, nx);
                        if let Some((distance, dry, base)) = vox.read(point) {
                            wet = wet.max(vis * Cloud::carve(point, vox.cell as f32, foot, distance, dry, z - base, ice));
                        }
                    }
                    for sub in followers(core, r) {
                        if z > sub.base + sub.top + sub.rad || z < sub.base - sub.rad * 0.5 { continue; }
                        let sub_half = (2.2 * sub.rad + sub.top * lean_mag).max(sub.rad * 1.8) as f64;
                        let off = add(p, sc(sub.d, r), -1.0);
                        if dot(off, off) > sub_half * sub_half { continue; }
                        let target = (foot as f64 * 0.55).max(sub_half / 20.0);
                        let nx = (((2.0 * sub_half / target) as usize + 4) / 8 * 8).clamp(24, 40);
                        let vox = self.grown(sub, r, age, sub_half, nx);
                        if let Some((distance, dry, base)) = vox.read(point) {
                            wet = wet.max(vis * Cloud::carve(point, vox.cell as f32, foot, distance, dry, z - base, ice));
                        }
                    }
                });
            }
        } else {
            let moving = Seed { lean: air.shear.map(|x| (x * 0.022).clamp(-0.7, 0.7)), ..seed };
            let shift = moving.lean_at((z - air.base).max(0.0));
            let origin = sc(unit(add(add(p, e, -shift[0] as f64), n, -shift[1] as f64)), r);
            let scale_world = (air.radius / 0.85).clamp(0.25, 4.0) as f64;
            let clump = noise(sc(origin, 1.0 / (28.0 * scale_world)), key.wrapping_add(401));
            let cluster = smooth(-0.60, 0.65, clump);
            let cu_base = (air.cover * 1.75 * (0.40 + 1.15 * cluster)).min(2.6);
            let mut crowd = 0.0f32;
            let mut veil = 0.0f32;
            for (i, (base_size, share, period)) in families::heaps(0.35 + 0.65 * cluster).into_iter().enumerate() {
                let size = base_size * scale_world;
                let visible = 1.0 - smooth(0.10, 0.24, foot / size as f32);
                let mut near = crowd;
                if visible < 1.0 && z > air.base && z < air.top {
                    let mean_rad = (size as f32 * 0.145).min(air.radius * 1.5);
                    let mean_top = (depth * (mean_rad / (air.radius * 1.3).max(0.1)).powf(0.7)).clamp(0.15 * depth, depth);
                    if z < air.base + mean_top {
                        let cov = (0.095 * (cu_base * share * 2.4).min(0.95)).min(0.85);
                        let tn = 26.0 * 0.62 * mean_top;
                        let x = (z - air.base) / mean_top;
                        veil += (1.0 - visible) * (blend(tn, cov) * 0.33 / mean_top) * 6.0 * x * (1.0 - x);
                    }
                }
                if visible <= 0.0 { continue; }
                sources(origin, r, size, key.wrapping_add(13 * i as u32), 0.72, |delta, d, h| {
                    let (id, life) = families::birth(h, age, period);
                    let mut supply = cu_base * share * 2.4;
                    if i > 0 { supply *= 0.40 + 1.9 * crowd; }
                    if air.street > 0.0 && speed > 0.0 {
                        let (e, n) = frame(d);
                        let along = add(sc(e, (east / speed) as f64), n, (north / speed) as f64);
                        let q = warp_(sc(d, r), 2.0, 26.0, 44);
                        let rows = 1.49 * streak(q, along, 6.0, 11.0, 1.0, 0.30, 45u32.wrapping_add(key));
                        supply *= (0.75 * rows * air.street).exp().min(3.4);
                    }
                    let fed = families::supply(id, supply.min(0.95));
                    if fed <= 0.0 { return; }
                    let width = families::width(size, id);
                    let radius = (width * 1.15).min(air.radius * 2.0);
                    let distance = dot(delta, delta).sqrt() as f32;
                    near = near.max(fed * (1.0 - distance / (3.2 * width)));
                    let max_r = 2.0 * radius;
                    if distance >= max_r { return; }
                    let ratio = (radius / (air.radius * 1.35).max(0.1)).powf(0.72).clamp(0.22, 1.10);
                    let top = (depth * ratio * families::height(id)).clamp(0.14 * depth, depth);
                    if z - air.base > top + radius * 0.5 { return; }
                    let local = z - air.base;
                    let centre = sc(d, r);
                    let sample = sc(unit(add(centre, delta, 1.0)), r + local as f64);
                    let heap = Seed {
                        d, id, life, base: 0.0, top, rad: radius, wind: [0.0; 2], ..seed
                    };
                    let half = (2.0 * radius as f64).max(top as f64 * 0.45);
                    let target = (foot as f64 * 0.60).max(radius as f64 * 0.095);
                    let nx = (((2.0 * half / target) as usize + 4) / 8 * 8).clamp(24, 40);
                    let vox = self.grown(heap, r, age, half, nx);
                    if let Some((dist, dry, _)) = vox.read(sample) {
                        let e_val = visible * fed * Cloud::carve(point, vox.cell as f32, foot,
                            dist, dry, local, ice);
                        wet = wet.max(e_val);
                    }
                });
                crowd = near;
            }
            wet += veil;
        }
        amount[0] += wet * (1.0 - ice);
        amount[1] += wet * ice;
        amount
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::field::HOME;

    #[test]
    fn same_hull_as_the_light_reference_along_the_centre_line() {
        let seed = Seed {
            d: HOME, base: 1.0, rad: 0.85, top: 1.9, life: 0.5, lean: [0.12, 0.05],
            wind: [0.9, 0.44], id: 11, stop: 9.0, kind: 0, feet: crate::grow::WHOLE,
        };
        let r = 6371.0;
        let reference = Cloud::grow(r, 3.2, 96, 3.75, &[seed], 0.0);
        let mut nursery = Nursery::default();
        let vox = nursery.grown(seed, r, 0.0, 3.2, 96);
        let mut dense = false;
        for i in 1..48 {
            let z = i as f32 * vox.cell as f32;
            let point = sc(HOME, r + z as f64);
            let (s, dry, base) = vox.read(point).expect("inside the seeded hull grid");
            let ext = Cloud::carve(point, vox.cell as f32, 0.02, s, dry, z - base, 0.0);
            let old = reference.ext([0.0, 0.0, z], 0.02);
            assert!((ext - old).abs() < 0.01, "height {z} km, reference {old} per km, read {ext} per km");
            dense |= ext > 1.0;
        }
        assert!(dense);
        nursery.grown(seed, r, 0.0, 3.2, 96);
        assert_eq!(nursery.0.len(), 1);
        nursery.grown(seed, r, 0.5, 3.2, 96);
        assert_eq!(nursery.0.len(), 2);
    }
}
