pub fn plan(r: &Rec) -> Plan {
    let k = &r.craft;
    let mut p = Plan {
        form: Form::Craft,
        d: 0.,
        n: 1,
        span: 0.,
        f: 0.,
        hole: 0.,
        fine: r.wave / 16.0,
        cool: 0.,
        shades: 0,
        house: 0.,
        power: 0.,
        mass: 0.,
        cells: 0.,
        radiator: 0.,
        send: 0.,
        boom: 0.,
        heaters: 0,
        sharp: r.sharp,
        faint: r.faint,
        short: vec![],
    };
    let off = matches!(r.place, Place::Orbit | Place::Deep | Place::Lens);
    let see = if off || k.calm >= 1.0 { 0.0 } else { 0.8 * ARC * (1.0 - k.calm) };
    match r.sig {
        Sig::Light if k.lens <= 0.0 && k.blank <= 0.0 => {
            let floor = if r.aim == "sun" { 2.0 * ARC } else { 60.0 * ARC };
            p.sharp = r.sharp.max(floor);
            if r.sharp < floor {
                p.short.push("the eye is not that sharp".into())
            }
            p.f = k.mark / p.sharp;
            p.d = k.mark;
            p.form = match r.aim.as_str() {
                "rise" => {
                    if r.field < 0.01 {
                        Form::Slot
                    } else {
                        Form::Stones
                    }
                }
                "meridian" | "sun" => Form::Masonry,
                _ => Form::Rings,
            };
            if p.form == Form::Rings {
                let big = k.span.max(0.6);
                if p.f > big {
                    p.f = big;
                    p.sharp = k.mark / p.f;
                    p.short.push(format!("rings wider than {big:.1} m sag"))
                }
            }
        }
        Sig::Light | Sig::Heat if r.place == Place::Lens => {
            p.form = Form::Swarm;
            p.f = 9.7e13;
            p.hole = 0.2;
            p.d = if r.step == "far" { 30.0 } else { 1.0 };
            p.n = if r.step == "far" { 40 } else { 1 };
            p.sharp = r.sharp;
            p.span = p.d * 60.0
        }
        Sig::Light | Sig::Heat => {
            let sharp = r.sharp.max(see);
            let mut d = limit(r.wave, sharp);
            let t = k.wait;
            let mut calm = sharp;
            if r.faint > 0.0 && r.aim != "sun" {
                let a = area_for(r.faint, t, k.yield_, sharp.max(0.02 * ARC));
                d = d.max((4.0 * a / PI).sqrt() * 1.06)
            }
            p.hole = 0.25;
            if d <= k.lens && r.wave < 2e-6 && !off {
                p.hole = 0.0;
                p.f =
                    if k.achromat { d * (13.0 + 6.0 * clamp(d / 1.0, 0.0, 1.0)) } else { colour_length(d, r.wave).max(d * 12.0) };
                p.form = if r.aim == "meridian" {
                    Form::Transit
                } else if r.aim == "sun" {
                    Form::SunTower
                } else if p.f > 11.0 && !k.achromat {
                    Form::LongLens
                } else if d > 0.25 {
                    Form::DomeLens
                } else {
                    Form::Lens
                }
            } else if d <= k.blank {
                p.f = d * (k.fast + if off { 0.4 } else { 0.0 });
                p.form = if off {
                    Form::Craft
                } else if !k.achromat {
                    p.f = d * 9.0;
                    Form::FrameMirror
                } else {
                    Form::DomeMirror
                }
            } else if k.phased {
                if d > k.span && !off {
                    p.short.push(format!("wanted {d:.0} m"));
                    d = k.span
                }
                p.n = ((PI / 4.0 * d * d) / (0.866 * 1.4f64.powi(2)) * (if d > 100.0 { 0.02 } else { 1.0 })).ceil() as usize;
                p.f = d * k.fast;
                p.hole = 0.28;
                p.form = if off { Form::Craft } else { Form::Segments }
            } else {
                p.short.push(format!("wanted a mirror of {d:.1} m"));
                d = k.blank;
                p.f = d * if k.achromat { k.fast } else { 9.0 };
                p.form = if k.achromat { Form::DomeMirror } else { Form::FrameMirror }
            }
            if r.raw.s("need.mirror", "") == "liquid" {
                p.form = Form::Liquid;
                p.f = d * 1.5
            }
            if r.raw.s("need.block", "") == "star" {
                p.form = Form::Shade
            }
            calm = calm.max(limit(1.0, 1.0) * r.wave / d);
            p.d = d;
            p.sharp = calm;
            if r.faint > 0.0 {
                p.faint = faintest(PI / 4.0 * d * d * (1.0 - p.hole * p.hole), t, k.yield_, calm.max(0.02 * ARC))
            }
            let len = if p.form == Form::DomeMirror || p.form == Form::Segments { p.f + 2.0 } else { p.f };
            p.house = house_for(len, d);
            let long = r.raw.n("need.longest", r.wave);
            p.cool = if long > 1.5e-6 { cold_enough(long) } else { 0.0 };
            if p.form == Form::Craft && p.cool > 0.0 && !r.craft.phased {
                p.short.push("cannot keep cold".into())
            }
            if r.aim == "sun" && p.hole == 0.0 {
                p.f = p.f.max(2.2e-4 / p.sharp);
                p.house = 0.0
            }
            if r.body.heat && !off {
                p.form = Form::Pit;
                p.house = 0.0;
                p.f = p.d * 0.5
            }
            if p.form == Form::Shade {
                p.d = 4.0;
                let th = r.sharp;
                let rad = 13.0 * r.wave / th;
                p.span = 2.0 * rad;
                p.f = rad / th;
                p.n = 28
            }
        }
        Sig::Radio => {
            let sharp = r.sharp.max(1e-12);
            let ds = 1.02 * r.wave / sharp;
            let a = dish_area(r.faint.max(1e-9), r.wave, k.wait * 10.0, k.hiss);
            let da = (4.0 * a / PI).sqrt();
            p.fine = r.wave / 16.0;
            let d = ds.max(da);
            if r.wave > 1.6 && r.aim != "zenith" {
                p.form = Form::Field;
                p.d = r.wave * 0.5;
                p.n = (a / (r.wave * r.wave / 3.0)).ceil().clamp(16.0, 262144.0) as usize;
                p.span = ds.max((p.n as f64).sqrt() * r.wave * 0.6)
            } else if d <= k.span && !(r.aim == "zenith" && r.place == Place::Dark) {
                p.form = Form::Dish;
                p.d = d;
                p.f = 0.4 * d;
                p.hole = 0.1
            } else if r.aim == "zenith" {
                p.form = Form::Bowl;
                p.d = d;
                p.f = 0.46 * d;
                p.hole = 0.05
            } else {
                p.form = Form::Dish;
                p.d = r.raw.n("craft.dish", 25.0);
                p.n = ((a / (PI / 4.0 * p.d * p.d)).ceil() as usize).max(r.raw.n("craft.least", 27.0) as usize);
                p.span = ds;
                p.f = 0.36 * p.d;
                p.hole = 0.1
            }
            if off {
                p.form = if p.n > 1 { Form::Swarm } else { Form::Craft }
            }
            p.sharp = 1.02 * r.wave / p.span.max(p.d);
            let got = p.n as f64 * PI / 4.0 * p.d * p.d;
            p.faint = r.faint * a / got
        }
        Sig::Sound => {
            p.d = limit(r.wave, r.sharp);
            p.f = p.d * 0.5;
            p.fine = r.wave / 16.0;
            let deep = r.wave > 60.0;
            p.form = match r.aim.as_str() {
                "horizon" => Form::Wall,
                "one" => Form::Horn,
                _ if deep => Form::Rosette,
                _ => Form::Pit,
            };
            if p.form == Form::Horn {
                p.f = 1.2 * r.wave
            }
            if deep {
                p.span = p.d;
                p.d = r.wave * 0.05;
                p.n = 4
            }
        }
        Sig::Strain => {
            let jit = if off { 1.0e-11 } else { 4e-20 };
            p.span = jit / r.faint;
            p.form = if off { Form::Swarm } else { Form::Arms };
            p.n = if off { 3 } else { 2 };
            p.d = if off { 0.3 } else { (4.0 * r.wave * p.span / PI).sqrt() * 5.0 }
        }
        Sig::Neutrino => {
            let kg = r.faint;
            if kg > 5e8 {
                p.form = Form::Strings;
                let gap = 125.0;
                let cube = (kg / 917.0).cbrt();
                p.span = cube;
                p.d = gap;
                p.n = (cube * cube / (gap * gap * 0.87)).round() as usize;
                p.f = 17.0
            } else {
                p.form = Form::Tank;
                p.d = (kg / 1000.0 / (PI / 4.0 * 1.05)).cbrt();
                p.f = p.d * 1.05;
                p.n = (0.40 * (PI * p.d * p.f + PI / 2.0 * p.d * p.d) / (PI * 0.0625)) as usize
            }
        }
        Sig::Electric => {
            p.f = r.raw.n("craft.volt", 1e-5) / r.faint;
            p.sharp = r.sharp;
            p.form = match r.aim.as_str() {
                "near" => Form::Basin,
                "web" => Form::Web,
                _ => Form::Electrodes,
            };
            p.d = r.raw.n("need.reach", 40.0);
            p.span = p.d * 2.0;
            p.n = ((TAU / r.sharp.max(0.02)) as usize).clamp(8, 256)
        }
        Sig::Magnetic => {
            p.d = 0.3;
            p.boom = boom_for(r.raw.n("craft.moment", 1.0), r.faint)
        }
        Sig::Touch => {
            p.n = r.raw.n("need.tones", 24.0) as usize;
            p.form = match r.aim.as_str() {
                "web" => Form::Web,
                "sway" => Form::Pendulum,
                "skin" => Form::Drums,
                _ => Form::Reeds,
            };
            p.d = r.wave;
            p.f = r.raw.n("need.high", 3.0);
            p.span = r.raw.n("need.reach", 20.0)
        }
        Sig::Tide => {
            p.form = match r.aim.as_str() {
                "turn" => Form::Pendulum,
                "above" => Form::Kite,
                _ => Form::Trough,
            };
            p.f = k.mark / 9.0 / r.faint;
            p.d = r.raw.n("need.reach", 6.0);
            p.sharp = r.sharp;
            if p.form == Form::Kite {
                p.f = p.d * 3.0
            }
            if p.form == Form::Pendulum {
                p.f = (k.mark * 60.0 / r.faint).min(k.span)
            }
        }
        Sig::Send => {
            p.form = Form::Craft;
            p.d = r.raw.n("need.dish", 2.4)
        }
    }
    if off {
        let own = match r.sig {
            Sig::Send => r.raw.n("need.work", 5000.0),
            _ => 120.0 + 260.0 * p.d.min(9.0) + r.raw.n("need.work", 0.0),
        };
        let far = r.sun < 60.0;
        let tx = if far { 20.0 } else { (own * 0.1).max(20.0) };
        if r.rate > 0.0 && r.home > 0.0 {
            p.send = send_dish(
                r.rate,
                r.home,
                tx,
                r.raw.n("craft.link", 0.036),
                r.raw.n("craft.ear", if r.home < 1e9 { 13.0 } else { 70.0 }),
            )
            .max(0.3)
        }
        p.power = own + tx * 2.5;
        p.mass = p.power / k.thrift.max(0.05);
        if far {
            p.heaters = (p.power / 157.0).ceil() as usize
        } else {
            p.cells = p.power / (r.sun * k.cell * 0.75)
        }
        let warm: f64 = 290.0;
        p.radiator = p.power / (0.85 * crate::constants::STEFAN_WM2_K4 * (warm.powi(4) - 4e8));
        if r.aim != "world" && p.cool > 0.0 {
            p.shades = shades(r.sun, p.cool)
        }
        if r.raw.n("need.magnet", 0.0) > 0.0 {
            p.boom = boom_for(1.0, r.raw.n("need.magnet", 1e-10))
        }
    }
    p
}
