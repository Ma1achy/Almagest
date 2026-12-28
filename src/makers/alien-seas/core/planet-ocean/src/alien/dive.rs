use super::*;

pub fn bed(v: &Scene, band: &str) -> Result<Ground, String> {
    let shot = &v.shot;
    let mut ground = Ground::new(v.form, &v.world, shot.place.depth, v.world.seed ^ 77)?;
    let water = {
        let b = Bands::new(band, shot.air.star);
        Water::new(&shot.liquid, &b)
    };
    let grows = v.world.grows();
    let z = -shot.at[2];
    if grows && !matches!(v.zone, Zone::Brine | Zone::Vents | Zone::Dark) {
        ground.film = flesh(
            &water.bands,
            &catchers(&v.world, &Water::new(&shot.liquid, &Bands::new("visible", shot.air.star)), z, 3),
            0.35,
            0.4,
        )
        .0;
        ground.cover = if z < 60.0 { 0.85 } else { 0.25 };
        ground.other = flesh(&water.bands, &[Dye(480.0, 60.0, 2.0), Dye(550.0, 45.0, 1.8)], 0.10, 0.4).0;
        ground.share = 0.55;
    }
    if grows && v.zone == Zone::Vents {
        ground.other = flesh(&water.bands, &[Dye(430.0, 60.0, 0.5)], 0.03, 0.4).0;
        ground.share = 0.5;
    }
    if grows && v.zone == Zone::Dark {
        ground.other = flesh(&water.bands, &[Dye(430.0, 60.0, 0.5)], 0.2, 0.4).0;
        ground.share = 0.2;
    }
    Ok(ground)
}
pub fn make(v: &Scene, o: &Opts) -> Result<Dive, String> {
    let mut shot = v.shot.clone();
    let ground = bed(v, &o.band)?;
    let pillars = ground.pillars.clone();
    let lake = ground.lake;
    let springs = v.form == Form::Springs;
    shot.place.seed = v.world.seed;
    shot.place.land = Some(Made(Arc::new(ground)));
    let mut s = build(&shot, o, middle(&shot));
    if springs {
        s.floor.vents = pillars
            .iter()
            .map(|p| {
                let w = p.id as f32 * 1.7;
                let k = |o: f32| 0.05 * grad2(2.6 + o, o, p.id);
                Vent {
                    at: p.at,
                    h: p.h,
                    r: p.r,
                    lean: [
                        p.lean[0] + k(1.3) - 0.10 * (5.0 + w).sin(),
                        p.lean[1] + k(5.7) - 0.10 * (4.3 + w * 1.3).cos(),
                    ],
                    id: p.id,
                    hot: p.runs && p.h > 3.0,
                }
            })
            .collect();
    }
    if v.zone == Zone::Brine {
        s.brine = Some(Brine { level: lake, n: 1.027, murk: 0.35, seed: v.world.seed, t: 0.0 });
    }
    Ok(s)
}
pub type Kept = (HashMap<(u32, u32, i32), u32>, Vec<Arc<Mesh>>);
pub fn moment(s: &mut Dive, v: &Scene, o: &Opts, t: f64, err: f32, kept: &mut Option<Kept>) {
    s.alien = None;
    s.moment(&v.shot, o, t);
    if let Some(b) = &mut s.brine {
        b.t = t as f32;
    }
    if !v.world.grows() {
        return;
    }
    let life = {
        let mut m = Make::new(&v.world, s, t as f32, err);
        if let Some((k, l)) = kept.take() {
            m.kept = k;
            m.life.meshes = l;
        }
        m.lucky = v.lucky;
        m.divers = v.divers;
        m.first = v.first;
        m.hour = v.hour + (t as f32 - 30.0) / v.world.day * 24.0;
        m.mark = v.mark;
        m.ahead = v.ahead;
        m.fill(v.zone, v.reach);
        m.sway();
        let mut all = m.life.meshes.clone();
        for i in &m.passing {
            all[*i as usize] = Arc::new(Mesh::default());
        }
        *kept = Some((m.kept.clone(), all));
        let mut l = m.life;
        let sun = s.nets.as_ref().map(|n| (n.sun, n.lean));
        let f = &s.floor;
        l.ready(
            sun,
            s.at,
            &s.water,
            &|p, d| if f.rough(p) < 0.0 { 0.0 } else { f.free(p, d, 0.05, 26.0, 0.15) },
            v.reach * 0.9,
        );
        l
    };
    s.alien = Some(life);
}
pub fn lives(s: &mut Dive, v: &Scene, t: f64, err: f32) -> Life {
    let mut m = Make::new(&v.world, s, t as f32, err);
    m.lucky = v.lucky;
    m.divers = v.divers;
    m.first = v.first;
    m.hour = v.hour;
    m.mark = v.mark;
    m.ahead = v.ahead;
    m.fill(v.zone, v.reach);
    m.sway();
    m.life
}
pub fn asks(s: &Dive, v: &Scene, t: f64) -> (Sea, usize) {
    let m = Make::new(&v.world, s, t as f32, 1.0);
    let mut a = m.place(v.zone);
    if v.zone == Zone::Skin {
        a.depth = 2.0;
    }
    (a, if matches!(v.zone, Zone::Study(0 | 1)) { 48 } else { 0 })
}
