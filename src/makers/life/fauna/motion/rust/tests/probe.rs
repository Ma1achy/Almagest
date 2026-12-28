use rosse_motion::{math::*, sample::*, walk::*};
fn rough(x: f64, y: f64) -> f64 {
    0.55 * (x * 0.30 + 0.4).sin() * (y * 0.26).cos() + 0.16 * (x * 0.9 + y * 0.6).sin() + 0.05 * (x * 2.3 - y * 1.9).sin()
}
fn day(t: f64, top: f64) -> Order {
    let mut o = Order::default();
    match t {
        t if t < 2.0 => {}
        t if t < 7.0 => {
            o.speed = 0.10 * top;
        }
        t if t < 10.0 => {
            o.speed = 0.12 * top;
            o.yaw = 1.5;
        }
        t if t < 13.0 => {
            o.yaw = 3.0;
        }
        t if t < 17.0 => {
            o.yaw = 3.0;
            o.graze = 1.0;
        }
        t if t < 18.0 => {
            o.yaw = 3.0;
            o.alert = 1.0;
        }
        t if t < 23.0 => {
            o.yaw = 3.0;
            o.speed = top;
            o.hurry = 1.0;
        }
        t if t < 26.0 => {
            o.yaw = 3.0;
            o.speed = 0.3 * top;
        }
        t if t < 29.0 => {
            o.yaw = 3.0;
        }
        t if t < 37.0 => {
            o.yaw = 3.0;
            o.lie = true;
        }
        _ => {
            o.yaw = 3.0;
            if t > 43.0 {
                o.speed = 0.1 * top;
            }
        }
    }
    o
}
fn bodies() -> Vec<(&'static str, Build, f64, f64)> {
    vec![
        ("deer", deer(0.9, 55.0), 9.81, 11.0),
        ("calf", deer(0.4, 6.0), 9.81, 6.0),
        ("deer on a light world", deer(0.9, 55.0), 3.0, 6.0),
        ("six legs", beast(3, 1.2, 0.5, 0.6, 3, 40.0), 7.8, 4.0),
        ("eight legs", beast(4, 1.6, 0.8, 0.45, 3, 90.0), 9.81, 6.0),
        ("twelve legs", beast(6, 3.0, 0.8, 0.5, 4, 400.0), 9.81, 4.0),
        ("two legs", beast(1, 0.9, 0.9, 0.1, 3, 60.0), 9.81, 5.0),
        ("heavy world", beast(3, 1.2, 0.35, 0.9, 3, 40.0), 20.0, 3.0),
    ]
}
#[test]
#[ignore]
fn trace() -> Result<(), Box<dyn std::error::Error>> {
    let body = std::env::var("BODY")?.parse::<usize>()?;
    let (_, b, g, top) = bodies().into_iter().nth(body).ok_or("choose a body in the probe")?;
    let l: usize = std::env::var("LEG")?.parse()?;
    if l >= b.legs.len() {
        return Err("choose a leg of the selected body".into());
    }
    let range = std::env::var("AT")?;
    let (start, end) = range.split_once(',').ok_or("give two times separated by a comma")?;
    let at = [start.parse::<f64>()?, end.parse::<f64>()?];
    let mut w = Walker::new(b, 9, g, 0.0, 0.0, 0.0, &rough);
    let mut was = vec![O; 2];
    for i in 0..(at[1] * 60.0) as usize {
        let t = i as f64 / 60.0;
        w.run(t, &rough, &|t| day(t, top));
        let f = w.frame(t);
        let p = f.feet[l].p;
        if t >= at[0] {
            let q = &w.feet[l];
            let r = f.axes.back(p - f.trunk);
            let k = w.gait(w.v);
            println!("{t:.3} v {:.2} a {:.2} duty {:.2} clock {:.3} u {:+.3} step {:.3} kink {:.3} | body {:+.2} {:+.2} {:+.2} | to-trunk {:+.2} {:+.2} land {:+.3} high {:.3} trunk {:.2}", w.v, (w.v - was[1].0).abs(), k.duty, w.clocks()[l], q.u, (p - was[0]).len(), (p - was[0] * 2.0 + was[1]).len(), r.0, r.1, r.2, q.to.0 - f.trunk.0, q.to.1 - f.trunk.1, p.2 - rough(p.0, p.1), f.trunk.2, w.height());
        }
        was = vec![p, was[0]];
    }
    Ok(())
}
