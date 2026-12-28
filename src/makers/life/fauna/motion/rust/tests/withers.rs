use rosse_motion::{math::*, sample::*, walk::*};
#[test]
fn ends_of_the_body_rise_in_turn() {
    let flat = |_: f64, _: f64| 0.0;
    for (n, b, v) in [
        ("deer walk", deer(0.9, 55.0), 1.2),
        ("deer trot", deer(0.9, 55.0), 3.4),
        ("six legs", beast(3, 1.2, 0.5, 0.6, 3, 40.0), 1.0),
    ] {
        let mut w = Walker::new(b, 7, 9.81, 0.0, 0.0, 0.0, &flat);
        let o = |_: f64| Order { speed: v, ..Order::default() };
        w.run(6.0, &flat, &o);
        let mut r = [(9.0f64, -9.0f64); 3];
        let mut pr = (9.0f64, -9.0f64);
        let mut ro = pr;
        for i in 0..480 {
            w.run(6.0 + i as f64 * DT, &flat, &o);
            let f = w.frame(w.time());
            for (k, s) in [-1.0, 0.0, 1.0].iter().enumerate() {
                let z = f.back(*s).0 .2;
                r[k] = (r[k].0.min(z), r[k].1.max(z));
            }
            let p = f.axes.0 .2;
            pr = (pr.0.min(p), pr.1.max(p));
            let q = f.axes.1 .2;
            ro = (ro.0.min(q), ro.1.max(q));
        }
        let mm = |x: (f64, f64)| (x.1 - x.0) * 1e3;
        println!(
            "{n}: rump {:.0} mm, middle {:.0} mm, withers {:.0} mm; pitch {:.1} deg, roll {:.1} deg",
            mm(r[0]),
            mm(r[1]),
            mm(r[2]),
            (pr.1 - pr.0).to_degrees(),
            (ro.1 - ro.0).to_degrees()
        );
    }
}
