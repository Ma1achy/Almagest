use sea::door::*;
fn put() {
    let v = unsafe { std::slice::from_raw_parts(at(), size()) };
    println!("{}", v.iter().map(|x| format!("{:08x}", x.to_bits())).collect::<Vec<_>>().join(" "));
}
fn main() {
    sea(9.81, 9.0, 0.6, 5e5, 48.0, 1e9, 7, 128, 4, 0.05);
    fill(60.0);
    put();
    waves(-40.0, 13.0, 3.7, 1.9, 40, 0.05);
    put();
    waves(200.0, -90.0, 41.0, 17.0, 20, 4.0);
    put();
    for k in 0..5 {
        coast(k, 1.3, 9.0, 1.2, 200.0, 96, 0.0, 20.0, 6);
        put();
        surf(-120.0, -60.0, 6.1, 4.3, 30, 41.0);
        put();
    }
    sea(9.81, 11.0, 0.6, 5e5, 48.0, 1e9, 7, 128, 4, 0.05);
    foam(60.0, 11.0, 11.0, 0.6, 30.0, 400.0, 0.0, 0.0, 0.0, 0.0, 96, 0.6);
    put();
    froth(-20.0, 9.0, 1.3, 0.4, 30, 0.1);
    put();
    froth(-300.0, 90.0, 31.0, -7.0, 30, 3.0);
    put();
    cover(3.0, -8.0, 0.21, 0.13, 40, 0.4, 0.05);
    put();
    water(0.12, 0.0, 0.0, 0.0, 1);
    put();
    for k in [0, 3] {
        land(k, 48);
        put();
        land_surf(-30.0, -20.0, 2.3, 1.1, 40, 4000.0, 0.05);
        put();
    }
    if std::env::args().any(|x| x == "all") {
        for k in 0..8 {
            let t = std::time::Instant::now();
            land(k, 120);
            eprintln!("{} {:.1} s", PLACES[k], t.elapsed().as_secs_f32());
            put();
            land_surf(-30.0, -20.0, 2.3, 1.1, 40, 4000.0, 0.05);
            put();
        }
    }
}
