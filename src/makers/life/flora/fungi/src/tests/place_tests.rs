#[cfg(test)]
mod tests {
    use super::*;
    fn wood(sorts: &[(&'static str, f32)], month: f32, rain: f32, c: Clim, lat: f32, rockname: &str) -> Plot {
        Plot {
            half: 20_000.0,
            site: site(c, lat),
            rock: rock::Rock::named(rockname),
            month,
            rain,
            trees: grove(sorts, 20_000.0, 4200.0, 5),
            h: Box::new(|x, y| 300.0 * noise(V(x * 2e-4, y * 2e-4, 1.0))),
            seed: 7,
        }
    }
    fn cool() -> Clim {
        clim(7.5, 9.0, 820.0, 560.0, 0.80, 0.15, 9.0, 0.3)
    }
    fn count(f: &[Found], k: &str) -> usize {
        f.iter().filter(|x| x.kind == k).count()
    }
    fn many(sorts: &[(&'static str, f32)], month: f32, rain: f32, c: Clim, lat: f32, rk: &str) -> Vec<Found> {
        let ns = all();
        (0..6)
            .flat_map(|s| {
                let mut p = wood(sorts, month, rain, c, lat, rk);
                p.seed = 7 + s;
                p.trees = grove(sorts, 20_000.0, 4200.0, 5 + s);
                fruit(&p, &ns)
            })
            .collect()
    }
    #[test]
    fn partner_needs_its_tree() {
        let a = many(&[("birch", 1.0)], 9.3, 1.2, cool(), 55.0, "granite");
        let b = many(&[("willow", 1.0)], 9.3, 1.2, cool(), 55.0, "granite");
        assert!(count(&a, "fly-agaric") > 20, "{}", count(&a, "fly-agaric"));
        assert_eq!(count(&b, "fly-agaric"), 0)
    }
    #[test]
    fn no_dead_wood_no_shelves() {
        let ns = all();
        let mut p = wood(&[("beech", 1.0)], 9.3, 1.2, cool(), 55.0, "till");
        for t in &mut p.trees {
            t.rot = -1.0;
            t.lie = None
        }
        let f = fruit(&p, &ns);
        assert!(f.iter().all(|x| ns.iter().any(|n| n.kind.name == x.kind && !matches!(n.eats, Eats::Wood | Eats::Killer))))
    }
    #[test]
    fn dry_weeks_and_winter_stop_soft_kinds_only() {
        let wet = many(&[("beech", 1.0), ("birch", 1.0)], 9.3, 1.2, cool(), 55.0, "till");
        let win = many(&[("beech", 1.0), ("birch", 1.0)], 0.7, 1.0, cool(), 55.0, "till");
        assert!(count(&wet, "honey") > 0);
        assert_eq!(count(&win, "honey") + count(&win, "fly-agaric") + count(&win, "cep"), 0);
        assert!(count(&win, "turkey-tail") > 0);
        let ns = all();
        let n = ns.iter().find(|n| n.kind.name == "cep").unwrap();
        let p = |rain| wood(&[("beech", 1.0)], 9.0, rain, clim(9.0, 9.0, 600.0, 640.0, 0.7, 0.0, 9.0, 0.3), 50.0, "till");
        assert!(season(n, &p(1.8)) > 2.0 * season(n, &p(0.1)))
    }
    #[test]
    fn spring_brings_morels_autumn_does_not_bring_elf_cups() {
        let s = [("oak", 1.0), ("willow", 1.0)];
        let a = many(&s, 4.0, 1.2, cool(), 52.0, "limestone");
        assert!(count(&a, "morel") > 0, "no morels");
        let ns = all();
        let n = ns.iter().find(|n| n.kind.name == "elf-cup").unwrap();
        let q = |m| season(n, &wood(&s, m, 1.0, cool(), 52.0, "limestone"));
        assert!(q(3.2) > 2.0 * q(9.0), "{} {}", q(3.2), q(9.0))
    }
    #[test]
    fn sour_and_limy_ground_part() {
        let s = [("beech", 1.0), ("birch", 1.0)];
        let a = many(&s, 4.0, 1.2, cool(), 52.0, "limestone");
        let b = many(&s, 4.0, 1.2, cool(), 52.0, "granite");
        assert!(count(&a, "morel") > count(&b, "morel"));
        let a = many(&s, 9.3, 1.2, cool(), 52.0, "limestone");
        let b = many(&s, 9.3, 1.2, cool(), 52.0, "granite");
        assert!(count(&b, "fly-agaric") > count(&a, "fly-agaric"))
    }
    #[test]
    fn night_bonnets_want_warm_wet_woods() {
        let a = many(&[("beech", 1.0)], 6.5, 1.2, clim(22.0, 4.0, 2400.0, 1100.0, 0.88, 0.3, 6.5, 0.2), 20.0, "basalt");
        let b = many(&[("beech", 1.0)], 6.5, 1.2, cool(), 55.0, "basalt");
        assert!(count(&a, "night-bonnet") > 10);
        assert_eq!(count(&b, "night-bonnet"), 0)
    }
    #[test]
    fn shelves_sit_on_the_wet_side() {
        let ns = all();
        let n: Vec<Need> = ns.into_iter().filter(|n| n.kind.name == "turkey-tail").collect();
        let mut p = wood(&[("beech", 1.0)], 9.0, 1.0, cool(), 55.0, "till");
        let (mut w, mut k) = (0.0, 0.0);
        for s in 0..20 {
            p.seed = s;
            p.trees = vec![Tree { sort: "beech", x: 0.0, y: 0.0, r: 160.0, rot: 0.4, lie: None, high: 3000.0, age: 80.0 }];
            for f in fruit(&p, &n) {
                let o = f.out.unwrap();
                w += damp_side(&p, o.1.atan2(o.0));
                k += 1.0
            }
        }
        assert!(k > 50.0 && w / k > 0.70, "{k} {}", w / k)
    }
    #[test]
    fn rings_lie_at_the_threads_front() {
        let ns: Vec<Need> = all().into_iter().filter(|n| n.kind.name == "fly-agaric").collect();
        let mut p = wood(&[("birch", 1.0)], 9.3, 1.2, cool(), 55.0, "granite");
        p.trees = vec![Tree { sort: "birch", x: 0.0, y: 0.0, r: 90.0, rot: -1.0, lie: None, high: 1e4, age: 40.0 }];
        let mut n = 0;
        for s in 0..160 {
            p.seed = s;
            let r: Vec<f32> = fruit(&p, &ns).iter().map(|f| (f.x * f.x + f.y * f.y).sqrt()).collect();
            if r.len() > 3 {
                n += 1;
                let m = r.iter().sum::<f32>() / r.len() as f32;
                let sd = (r.iter().map(|x| (x - m) * (x - m)).sum::<f32>() / r.len() as f32).sqrt();
                assert!(sd < 0.25 * m && m > 800.0, "{m} {sd}")
            }
        }
        assert!(n > 5)
    }
    #[test]
    fn same_seed_same_wood() {
        let ns = all();
        let f = |s| {
            let mut p = wood(&[("beech", 1.0), ("birch", 1.0)], 9.3, 1.2, cool(), 55.0, "till");
            p.seed = s;
            fruit(&p, &ns).iter().map(|f| f.x.to_bits() as u64).sum::<u64>()
        };
        assert_eq!(f(3), f(3));
        assert_ne!(f(3), f(4))
    }
}
