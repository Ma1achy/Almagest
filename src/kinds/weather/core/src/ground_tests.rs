use super::*;

#[cfg(test)]
mod tests {
    use super::*;
    const P: Site = Site { lat: 47.0, lon: 20.0, wet: 0.65, coast: 700.0, ..SITE };
    const COLD_: Site = Site { lat: 58.0, lon: 30.0, wet: 0.9, coast: 500.0, ..SITE };
    fn at(d: f64, h: f64) -> Tick {
        ticks(d * 86400.0 + h * 3600.0)
    }
    #[test]
    fn any_order_same_bits() {
        let ask = |d: f64| {
            let t = at(d, 14.3);
            let (a, k) = say(&EARTH, &P, t);
            let c = cells(&EARTH, &P, t, 60.0);
            let w = Wind::new(&EARTH, &P, &a, &k, &c, t).at(0.1, 0.2, 3.0);
            format!("{:?}{:?}{:?}{:?}", k, c, w, lying(&EARTH, &P, t))
        };
        let days = [200.0, 12.0, 173.5];
        let one: Vec<String> = days.iter().map(|d| ask(*d)).collect();
        for (d, o) in days.iter().zip(&one).rev() {
            assert_eq!(&ask(*d), o)
        }
    }
    #[test]
    fn nothing_jumps() {
        for s in [P, COLD_] {
            for q in 0..160 {
                let t = at(3.0 + 2.27 * q as f64, 0.151 * q as f64);
                let d = ticks(30.0);
                let (a, b) = (air(&EARTH, &s, t), air(&EARTH, &s, t + d));
                assert!((a.c.t - b.c.t).abs() < 0.35, "{q} {} {}", a.c.t, b.c.t);
                assert!((a.c.wind - b.c.wind).abs() < 0.4, "{q} {} {}", a.c.wind, b.c.wind)
            }
        }
    }
    #[test]
    fn snow_comes_lies_and_goes() {
        let v: Vec<Lying> =
            (0..12).map(|m| lying(&EARTH, &COLD_, at(m as f64 * 30.4 + 15.0, 12.0))).collect();
        for (m, l) in v.iter().enumerate() {
            println!("month {m}: {:.1} mm, {:.2} m, soil {:.2} pools {:.1}", l.snow, l.deep, l.soil, l.pools)
        }
        assert!(v[1].snow > 5.0 && v[1].deep > 0.03, "winter {:?}", v[1]);
        assert!(v[6].snow == 0.0 && v[7].snow == 0.0)
    }
    #[test]
    fn lying_joins_over_a_step() {
        for m in 0..10 {
            let t = ticks(3.0 * 3600.0) * (8 * (37 * m + 11));
            let (a, b) = (lying(&EARTH, &COLD_, t - 1000), lying(&EARTH, &COLD_, t + 1000));
            assert!((a.snow - b.snow).abs() < 0.35 && (a.soil - b.soil).abs() < 0.01, "{m} {a:?} {b:?}")
        }
    }
    #[test]
    fn thunder_comes_late() {
        let f = Flash { t: 0, at: [3.0, 4.0], from: 6.0, ground: true, strokes: 3, power: 1.0, key: 5 };
        let (a, b, _) = f.thunder(&EARTH, 293.0).unwrap();
        assert!((a - 14.57).abs() < 0.1, "{a}");
        assert!(b > a + 3.0);
        assert!((sound(&EARTH, 293.15) - 343.4).abs() < 0.8);
        assert!((sound(&TITAN, 94.0) - 195.0).abs() < 8.0, "{}", sound(&TITAN, 94.0))
    }
    #[test]
    fn flashes_do_not_depend_on_how_asked() {
        let s = Site { lat: 37.0, lon: 262.0, wet: 0.8, coast: 900.0, ..SITE };
        let mut done = 0;
        for d in 120..230 {
            let a = at(d as f64, 22.5);
            let b = a + ticks(120.0);
            let all = flashes(&EARTH, &s, a, b, 60.0);
            if all.is_empty() {
                continue;
            }
            done += 1;
            let m = a + ticks(53.37);
            let mut two = flashes(&EARTH, &s, a, m, 60.0);
            two.extend(flashes(&EARTH, &s, m, b, 60.0));
            assert_eq!(format!("{all:?}"), format!("{two:?}"))
        }
        println!("{done} evenings with lightning");
        assert!(done > 5)
    }
    #[test]
    fn bows_and_dogs_stand_where_they_should() {
        assert!((bow(1.333, 1) - 42.1).abs() < 0.2, "{}", bow(1.333, 1));
        assert!((bow(1.333, 2) - 50.9).abs() < 0.3, "{}", bow(1.333, 2));
        assert!((bow(1.29, 1) - 49.0).abs() < 1.0)
    }
    #[test]
    fn gusts_have_the_right_spread() {
        let t = at(200.0, 13.0);
        let (a, k) = say(&EARTH, &P, t);
        let mut v = vec![];
        for i in 0..4000 {
            let w = Wind::new(&EARTH, &P, &a, &k, &[], t + ticks(i as f64 * 1.7));
            let u = w.at(0.0, 0.0, 10.0);
            v.push((u[0] * u[0] + u[1] * u[1]).sqrt())
        }
        let m = v.iter().sum::<f32>() / v.len() as f32;
        let s = (v.iter().map(|x| (x - m).powi(2)).sum::<f32>() / v.len() as f32).sqrt();
        println!("mean {m:.2} state {:.2} spread {s:.2}", a.c.wind);
        assert!((m / a.c.wind - 1.0).abs() < 0.45);
        assert!(s / m > 0.08 && s / m < 0.75)
    }
}
#[cfg(test)]
mod shape_tests {
    use super::*;
    use crate::shapes::*;
    #[test]
    fn layers_always_give_a_number() {
        let mut n = 0;
        for (q, s) in [
            Site { lat: 47.0, lon: 20.0, ..SITE },
            Site { lat: 57.0, lon: 340.0, sea: true, coast: -500.0, ..SITE },
        ]
        .iter()
        .enumerate()
        {
            for d in 0..180 {
                let t = ticks((d as f64 * 2.03 + 0.31 * q as f64) * 86400.0 + 6e8 * (d % 3) as f64);
                let (a, k) = say(&EARTH, s, t);
                for h in &k.sheets {
                    let (lo, hi) = h.span();
                    for i in 0..40 {
                        let p = [
                            (i as f32 * 7.7).sin() * 60.0,
                            (i as f32 * 3.1).cos() * 60.0,
                            lo + (hi - lo) * (i as f32 * 0.618).fract(),
                        ];
                        let (e, w) = h.at(p, 0.02, a.c.clock, None);
                        assert!(
                            e.iter().all(|x| x.is_finite() && *x >= 0.0) && w.is_finite(),
                            "{e:?} {h:?} {p:?}"
                        );
                        n += 1
                    }
                }
            }
        }
        println!("{n} points");
        assert!(n > 5000)
    }
}
