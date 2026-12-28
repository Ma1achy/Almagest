fn trail(k: &Rocket, t: f64, base: f64, wind: V, whole: f64) -> Vec<Puff> {
    let mut out = vec![];
    let mut q = R::new(k.seed, 21);
    let r0 = k.stages[0].r;
    let lift = k.events.iter().find(|e| e.0 == "lift" || e.0 == "clamp").map_or(0.0, |e| e.1);
    let size = puffy(k.mass / 3e5).clamp(0.35, 2.2);
    let _ = whole;
    if t > 0.1 {
        let n = 120;
        for i in 0..n {
            let te = (lift + 3.5) * i as f64 / n as f64;
            let age = t - te;
            if age <= 0.0 {
                continue;
            }
            let a = if q.u() < 0.7 { [0.0, PI][q.i(2)] + 0.35 * q.n() } else { q.r(0., TAU) };
            let reach = 62.0 * size * (1.0 - (-age / 4.5).exp()) * q.r(0.35, 1.1);
            let r = size * (3.0 + 5.2 * puffy(age)) * q.r(0.75, 1.25);
            let r = r * (1.0 - 0.45 * (reach / (75.0 * size)).min(1.0));
            let z = r * 0.30 + 0.55 * age * q.r(0.0, 1.0).powi(3) * 4.0;
            out.push(Puff {
                p: v(a.cos() * reach, a.sin() * reach, base + z) + wind * (age * 0.5),
                r,
                thick: 0.75 / r * (6.0 / (6.0 + age * 0.35)),
                hot: 320.0,
                white: 0.93,
            })
        }
    }
    let mut s = lift;
    let mut i = 0;
    while s < t {
        let a = k.at(s);
        let sp = {
            let b = k.at(s + 0.1);
            ((b.h - a.h).hypot(b.east - a.east) / 0.1).max(3.0)
        };
        let gap = (r0 * 1.4 + 0.25 * puffy(t - s)) / sp;
        if a.thrust > 0.0 {
            let age = t - s;
            let d = v(-a.lean.sin(), 0., -a.lean.cos());
            let r = size * (r0 * 0.55 / size + 1.0 + 1.75 * puffy(age)) * q.r(0.8, 1.2);
            let drift = v(q.n(), q.n(), q.n()) * (0.35 * puffy(age));
            let p = v(a.east, 0., base + a.h) + d * (r0 * 3.0 + 6.0) + wind * age * (1.0 + a.h / 4000.0) + drift;
            if p.2 > base {
                out.push(Puff {
                    p,
                    r,
                    thick: 0.95 / r * (r0 * 2.0 + 3.0) / (r0 * 2.0 + 3.0 + 0.05 * age),
                    hot: 300.0,
                    white: 0.86,
                })
            }
        }
        s += gap.clamp(0.015, 0.6);
        i += 1;
        if i > 5000 {
            break;
        }
    }
    out
}
/// source: tank-fire scaling 5.8 m^(1/3) m, 0.45 m^(1/3) s
pub fn blast(p: V, fuel: f64, age: f64, vel: V, seed: u64) -> (Vec<Puff>, f64, f64) {
    let c = fuel.max(10.0).cbrt();
    let (d, life) = (5.8 * c * 0.62, 0.45 * c);
    let k = (age / life).clamp(0.0, 3.0);
    let r = d * 0.5 * (1.0 - (-4.0 * k).exp());
    let mut q = R::new(seed, 41);
    let hot = mix(2150.0, 950.0, (k * 1.3).min(1.0));
    let rise = v(0., 0., 1.0) * (0.35 * d * k * k.min(1.2)) + vel * (life * 0.35 * (1.0 - (-k * 3.0).exp()));
    let n = 74;
    let l = (0..n)
        .map(|i| {
            let b = q.ball() * q.u().powf(0.45);
            let s = r * q.r(0.22, 0.46);
            let edge = b.len();
            let h = hot * (1.0 - 0.55 * (edge * 0.8 + 0.35 * k).min(1.0) * q.r(0.5, 1.2));
            Puff {
                p: p + rise + v(b.0, b.1, b.2) * (r * 0.85) + v(0., 0., if i % 5 == 0 { -r * 0.6 } else { 0.0 }),
                r: s,
                thick: 2.2 / s,
                hot: if k > 1.1 { 400.0 } else { h },
                white: 0.16,
            }
        })
        .collect();
    (l, if k < 1.0 { hot } else { 0.0 }, r)
}

pub fn launch(o: &O, kind: BandKind) -> (Scene, Cam) {
    let (mut s, cam) = launch_set(o, kind);
    launch_act(&mut s, o, kind, cam.eye, cam.look, g(o, "t", 3.0));
    (s, cam)
}
