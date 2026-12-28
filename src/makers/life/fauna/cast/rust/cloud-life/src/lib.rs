use ::body::{film::*, vector::*, mesh::Mesh, *};
pub struct Shape {
    pub m: Mesh,
    pub q: Vec<V>,
    pub uv: Vec<[f32; 2]>,
    pub rib: Vec<f32>,
    pub of: Vec<u16>,
    pub slack: Vec<f32>,
}
impl Shape {
    pub fn new(m: Mesh, q: Vec<V>, uv: Vec<[f32; 2]>, rib: Vec<f32>, of: Vec<u16>, slack: Vec<f32>) -> Shape {
        Shape { m, q, uv, rib, of, slack }
    }
}
#[derive(Debug)]
pub struct InvalidShape;
pub fn build(text: &str, seed: u64, pose: &str, puff: &str, names: &[&str], fine: f32) -> Result<Shape, InvalidShape> {
    let mut pf = Vec::new();
    for row in puff.split(';').filter(|s| !s.is_empty()) {
        let mut words = row.split_whitespace();
        let name = words.next().ok_or(InvalidShape)?;
        let mut number = || words.next().and_then(|v| v.parse::<f32>().ok()).filter(|x| x.is_finite()).ok_or(InvalidShape);
        let state = Puff { full: number()?, beat: number()? };
        if words.next().is_some() {
            return Err(InvalidShape);
        }
        pf.push((name, state));
    }
    let get = |n: &str| pf.iter().find(|x| x.0 == n || x.0 == "*").map(|x| x.1).unwrap_or_default();
    let b = Body::grow(text, &|_| String::new(), Who { seed, ..Who::default() });
    let turns = b.pose_text(pose).map_err(|_| InvalidShape)?;
    let fr = b.bones.pose(&turns);
    let (mut m, mut q, mut uv, mut rib, mut of, mut sl) = (Mesh::default(), vec![], vec![], vec![], vec![], vec![]);
    let mut add = |x: &Mesh, a: &[V], u: &[[f32; 2]], r: &[f32], k: u16, s: f32| {
        let o = m.p.len() as u32;
        m.p.extend(&x.p);
        m.n.extend(&x.n);
        q.extend(a);
        uv.extend(u);
        rib.extend(r);
        for t in &x.t {
            m.t.push([t[0] + o, t[1] + o, t[2] + o]);
            of.push(k);
            sl.push(s)
        }
    };
    for s in films(&b, &fr, fine, &get) {
        let k = names.iter().position(|n| *n == s.skin).unwrap_or(0) as u16;
        add(&s.m, &s.q, &s.uv, &s.rib, k, if s.weave == Weave::Cell { 1.0 - get(&s.name).full } else { 0.25 })
    }
    if !b.parts.is_empty() {
        let sk = b.skin(fine);
        let mv = b.posed(&sk, &fr, &[]);
        let k = names.iter().position(|n| *n == "flesh").unwrap_or(0) as u16;
        let (mut a, mut z) = (1e9f32, -1e9f32);
        for p in &sk.m.p {
            a = a.min(p.0);
            z = z.max(p.0)
        }
        let u: Vec<[f32; 2]> = sk.m.p.iter().map(|p| [(p.0 - a) / (z - a).max(1e-6), p.1.atan2(p.2) / 6.2831853 + 0.5]).collect();
        let r = vec![0.0; u.len()];
        let mm = Mesh { p: mv.p, n: mv.n, t: sk.m.t.clone() };
        add(&mm, &sk.m.p, &u, &r, k, 0.3);
    }
    if !b.eyes.is_empty() || !b.extras.is_empty() {
        let k = names.iter().position(|n| *n == "eye").unwrap_or(0) as u16;
        for t in b.hard(&fr, fine) {
            let x = &t.m;
            let u = vec![[0.5, 0.5]; x.p.len()];
            let r = vec![0.0; x.p.len()];
            add(x, &x.p, &u, &r, k, 0.0)
        }
    }
    Ok(Shape::new(m, q, uv, rib, of, sl))
}
