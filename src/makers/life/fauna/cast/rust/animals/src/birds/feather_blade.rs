fn blade(
    g: &mut Geo,
    b: &Blade,
    mat: u32,
    nv: usize,
    nu: usize,
    col: &dyn Fn(f32, f32) -> V,
    fit: Option<(&Body, f32)>,
    r: &mut Dice,
) {
    let s = b.n.cross(b.t).unit() * b.side;
    let base = g.p.len() as u32;
    let rag = [r.u(), r.u(), r.u(), r.u()];
    let mut pts = vec![];
    for i in 0..=nv {
        let v = 1.0 - (1.0 - i as f32 / nv as f32).powf(1.9);
        let out = ((v * 7.0).min(1.0).powf(0.6) * (1.0 - ((v - b.tip).max(0.0) / (1.0 - b.tip)).powi(2)).max(0.0).sqrt())
            .max(if i == nv { 0.0 } else { 0.05 });
        let ang = b.hook * v * v;
        let c = b.a + b.t * (b.l * v * (1.0 - 0.16 * b.hook * b.hook * v)) - b.n * (b.l * ang * 0.5);
        for j in 0..=nu {
            let u = j as f32 / nu as f32 * 2.0 - 1.0;
            let vane = if u > 0.0 { b.lead } else { 2.0 - b.lead };
            let ragged = 1.0 - 0.05 * rag[(i + j) % 4] * v;
            let x = u * vane * 0.5 * b.w * out * ragged;
            let sweep = -0.10 * b.w * u * u * out;
            let mut p = c + s * x + b.t * (sweep + if i == nv { 0.0 } else { 0.0 }) - b.n * (b.cup * b.w * u * u * out);
            if let Some((body, h)) = fit {
                let want = h * (0.35 + 1.0 * v) + 0.0006 * (1.0 - u * u);
                for _ in 0..2 {
                    let d = body.at(p).0;
                    let gr = body.grad(p, 0.0015);
                    p = p + gr * ((want - d) / gr.dot(gr).max(0.25));
                }
            }
            pts.push(p);
            g.vert(p, b.n, [u, v], col(u, v));
        }
    }
    let w = nu + 1;
    for i in 0..=nv {
        for j in 0..=nu {
            let q = |a: usize, c: usize| pts[a * w + c];
            let du = q(i, (j + 1).min(nu)) - q(i, j.max(1) - 1);
            let dv = q((i + 1).min(nv), j) - q(i.max(1) - 1, j);
            let mut m = du.cross(dv);
            if m.dot(b.n) < 0.0 {
                m = -m;
            }
            if m.len() > 1e-12 {
                g.n[base as usize + i * w + j] = m.unit();
            }
        }
    }
    for i in 0..nv as u32 {
        for j in 0..nu as u32 {
            let k = base + i * w as u32 + j;
            g.tri(k, k + 1, k + w as u32 + 1, mat);
            g.tri(k, k + w as u32 + 1, k + w as u32, mat);
        }
    }
}
fn rodm(g: &mut Geo, p: &[V], r: &[f32], m: u32, c: V) {
    let n = 8;
    let mut x = basis((p[1] - p[0]).unit()).0;
    let base = g.p.len() as u32;
    for i in 0..p.len() {
        let d = (p[(i + 1).min(p.len() - 1)] - p[i.max(1) - 1]).unit();
        x = (x - d * x.dot(d)).unit();
        let y = d.cross(x);
        for k in 0..n {
            let a = 6.2831853 * k as f32 / n as f32;
            let q = x * a.cos() + y * a.sin();
            g.vert(p[i] + q * r[i], q, [0.0; 2], c);
        }
    }
    for i in 0..p.len() as u32 - 1 {
        for k in 0..n as u32 {
            let (a, b) = (base + i * n as u32 + k, base + i * n as u32 + (k + 1) % n as u32);
            g.tri(a, b, b + n as u32, m);
            g.tri(a, b + n as u32, a + n as u32, m);
        }
    }
}
pub struct Shape {
    pub flesh: Vec<Loft>,
    pub skin: Skin,
    quills: Vec<Quill>,
    neck: V,
    crown: V,
    eye: V,
    eye_r: f32,
    shoulder: V,
    hip: V,
    rump: V,
    cell: f32,
}
#[derive(Clone, Copy)]
struct Quill {
    f: u32,
    u: f32,
    v: f32,
    flow: V,
    len: f32,
    rest: V,
}
