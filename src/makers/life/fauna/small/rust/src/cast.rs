use crate::{
    build::{self, Pose, WingPose},
    geo::*,
    host, life,
    look::*,
    math::*,
    motion,
    trace::*,
    Args,
};

#[derive(Clone, Copy)]
pub struct Light {
    pub az: f32,
    pub el: f32,
    pub haze: f32,
    pub cloud: f32,
    pub star: V,
    pub gas: f32,
}
pub const HOME: Light = Light { az: 60.0, el: 18.0, haze: 0.16, cloud: 0.2, star: V(20.0, 19.6, 18.4), gas: 1.0 };
impl Light {
    pub fn sun(&self) -> V {
        let (a, e) = (self.az.to_radians(), self.el.to_radians());
        V(a.cos() * e.cos(), a.sin() * e.cos(), e.sin())
    }
}

pub fn lens(v: &mut View, wide: f32, n: f32, k: &Args) {
    let wide = k.n("frame", wide);
    let d = (v.look - v.eye).len();
    let m = 36.0 / wide;
    let f = d * m / (1.0 + m);
    v.fov = 2.0 * (wide * 0.5 / d).atan().to_degrees();
    v.lens = f / (2.0 * k.n("stop", n));
    v.focus = d;
    v.blades = 9;
}
pub fn feel<'a>(s: &'a Scene) -> impl Fn(V, V) -> Option<(V, V)> + 'a {
    move |p, d| {
        s.trace::<false>(p, d, 1e-3, 40.0, 0.5, &mut O.clone()).filter(|h| !h.rod).map(|h| {
            let i = &s.inst[h.inst as usize];
            let q = &s.models[i.model as usize].tri[h.id as usize];
            let n = i.inv.tdir(V(q[3], q[4], q[5]).cross(V(q[6], q[7], q[8]))).unit();
            (p + d * h.t, if n.dot(d) > 0.0 { -n } else { n })
        })
    }
}
pub fn animal(s: &mut Scene, name: &str, p: Pose, on: Option<&Scene>, k: &Args) -> build::Body {
    let rec = build::read(name);
    let mut p = p;
    p.error_mm = k.n("e", p.error_mm);
    p.hair *= k.n("hair", 1.0);
    let b = if let Some(o) = on {
        let f = feel(o);
        let mut q = Pose {
            place: p.place,
            turn: p.turn,
            feet: p.feet,
            ground: None,
            wings: p.wings,
            error_mm: p.error_mm,
            worn: p.worn,
            dust: p.dust,
            hair: p.hair,
            seed: p.seed,
        };
        q.ground = Some(&f);
        build::grow(s, &rec, &q)
    } else {
        build::grow(s, &rec, &p)
    };
    b
}
pub struct Staged {
    pub near: Scene,
    pub far: Scene,
    pub view: View,
    pub light: Light,
}
#[cfg(not(target_arch = "wasm32"))]
pub fn stage(name: &str, k: &Args) -> Staged {
    try_stage(name, k).expect("the native test enumerates the registered scenes")
}
include!("habitats.rs");

fn stand(g: &Geo) -> Scene {
    let mut on = Scene::default();
    let mut q = g.clone();
    q.rod.clear();
    let id = on.model(q);
    on.put(id, M::ONE);
    on.seal();
    on
}
#[allow(non_snake_case)]
fn Sheet_blade(g: &mut Geo, k: &host::Skins, m: &M, l: f32, wide: f32, seed: f32) {
    host::Sheet {
        l,
        w: &[0.5, 0.9, 1.0, 0.8, 0.5, 0.05],
        wide,
        curl: -0.4,
        curl2: -0.9,
        cup: 0.3,
        ruff: 0.6,
        notch: 0.0,
        cell: 1.2,
        seed,
        c: &|_, _| V::all(1.0),
    }
    .put(g, m, k.dry);
}
fn ribbon(g: &mut Geo, k: &host::Skins, line: &[V], wide: f32, keel: f32) {
    let n = line.len() - 1;
    let fr = frames(line, Z);
    let tot: f32 = line.windows(2).map(|w| (w[1] - w[0]).len()).sum();
    g.sheet(n, 26, false, k.blade, &|u, v| {
        let i = (u * n as f32 + 0.5) as usize;
        let y = 2.0 * v - 1.0;
        let w = wide * list(&[0.8, 1.0, 1.0, 0.8, 0.3], u);
        Vert {
            p: line[i] + fr[i].0 * (y * w) + fr[i].1 * (y.abs().powf(1.4) * w * 0.05 * keel),
            n: O,
            uv: [u, v, u * tot, y * w],
            c: V::all(1.0),
            k: 1.0,
        }
    });
    for i in 0..n {
        for s in [-1.0f32, 1.0] {
            let w = wide * list(&[0.8, 1.0, 1.0, 0.8, 0.3], i as f32 / n as f32);
            let p = line[i] + fr[i].0 * (s * w) + fr[i].1 * (w * 0.05 * keel);
            g.strand(
                &[p, p + (fr[i].0 * s + (line[i + 1] - line[i]).unit()) * 0.10],
                &|t| 0.02 * (1.0 - t),
                &|_| V(0.8, 0.85, 0.7),
                k.hair,
            );
        }
    }
}
include!("surface/substrate.rs");
include!("growth/web.rs");
include!("garden/garden.rs");
include!("people.rs");
include!("movement/moving.rs");
