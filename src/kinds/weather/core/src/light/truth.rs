//! The truth: light traced backward from the eye by chance, every scattering, no grid, no table of light. Null collisions (Woodcock 1965; Galtier 2013;
//! spectral weights after Kutz et al. 2017): distances are drawn against an upper bound, so uneven cloud adds noise but no error.
//! Free of bias but for four stated things: straight rays (no bending); no polarisation; from the third turn on, cloud particles turn all four bands alike
//! (their g differs by .002, but the products of hundreds of unlike weights would drown the picture in colour noise); and, unless `exact`, a phase function blurred by 1.2 degrees for
//! starlight from the second scattering and by 5 degrees (14 from the fifth) when the eye looks more
//! than 35 degrees from the star (it removes rare bright specks; its effect is measured in the tests).
use crate::{base::*, field::*};
pub struct Way { pub exact: bool, /** 1.2 degrees of blur only */ pub tight: bool, /** 0: all orders */ pub orders: u32, /** starlight only, no light from sparks, ground glow or night */ pub plain: bool }
impl Default for Way { fn default() -> Way { Way { exact: false, tight: false, orders: 0, plain: false } } }
/// Share of light that gets from p to infinity along d through the volumes, without bias; the air is not counted.
fn clear(sc: &Scene, p: V, d: V, far: f32, rng: &mut Rng) -> B {
    let mut p = p; let mut w = B1; let mut left = far.min(sc.sky.ends(p, d, 0.0).1.map_or(0.0, |x| x.1)); let mut n = 0;
    loop { let (m, seg) = sc.bound(p, d); let seg = seg.min(left); if m <= 0.0 { left -= seg; if left <= 1e-6 { return w } p = mad(p, d, seg); n += 1; if n > 20000 { return w } if sc.sky.alt(p) > sc.sky.top { return w } continue }
        let mut t = 0f32; loop { let s = rng.log() / m; t += s; if t >= seg { break } let e = sc.ext(mad(p, d, t), 0.0); let g = e[DROP] + e[ICE] + e[RAIN]; for b in 0..4 { w[b] *= 1.0 - ((g + e[MIST] * sc.sky.mist[b]) / m).min(1.0) } let q = bmax(w); if q < 0.1 { if q <= 0.0 { return B0 } if rng.u() > q * 5.0 { return B0 } let k = 1.0 / (q * 5.0); w = bk(w, k.max(1.0)) } }
        left -= seg; if left <= 1e-6 { return w } p = mad(p, d, seg); n += 1; if n > 20000 { return w } }
}
/// Mirror part of rough water: share sent on, and its density by direction.
pub fn glint(v: V, i: V, n: V, m2: f32) -> f32 { let h = unit([v[0] + i[0], v[1] + i[1], v[2] + i[2]]); let (c, x, mv) = (dot(h, n), dot(h, v).max(1e-4), dot(n, v).max(1e-3)); if c <= 0.05 || dot(n, i) <= 0.0 { return 0.0 } let t2 = (1.0 - c * c) / (c * c); let ps = (-t2 / m2).exp() / (PI * m2); fresnel(x) * (x / (mv * c)).min(1.3) * ps / (c * c * c * 4.0 * x) }
#[inline] pub fn fresnel(c: f32) -> f32 { let c = c.clamp(0.0, 1.0); let s2 = (1.0 - c * c) / (1.334 * 1.334); let t = (1.0 - s2).sqrt(); let a = (c - 1.334 * t) / (c + 1.334 * t); let b = (1.334 * c - t) / (1.334 * c + t); 0.5 * (a * a + b * b) }
/// Light of a star, or of all of them, turned at p into the way back along d.
struct Kinds { s: [B; KA + KINDS], n: usize }
fn kinds(sc: &Scene, p: V, m: M3) -> (Kinds, B) { let k = sc.sky.k; let node = sc.sky.node(sc.sky.alt(p)); let mut s = [B0; KA + KINDS]; let mut e = node.ext; for i in 0..k { s[i] = node.sca[i] } for q in 0..sc.sky.phase.len() - k { let c = if q == MIST { bk(sc.sky.mist, m[q]) } else { [m[q]; 4] }; badd(&mut e, c, 1.0); s[k + q] = bmul(c, sc.sky.phase[k + q].omega) } (Kinds { s, n: sc.sky.phase.len() }, e) }
/// Radiance arriving at o from direction d, per band.
pub fn radiance(sc: &Scene, o: V, d: V, way: &Way, rng: &mut Rng) -> B { traced(sc, o, d, way, rng).0 }
/// The same, with the number of scatterings.
pub fn traced(sc: &Scene, o: V, d: V, way: &Way, rng: &mut Rng) -> (B, u32) { let mut n = 0; let l = trace(sc, o, d, way, rng, &mut n); (l, n) }
fn trace(sc: &Scene, o: V, d: V, way: &Way, rng: &mut Rng, count: &mut u32) -> B {
    let sky = &sc.sky; let mut l = B0; let mut w = B1; let (mut p, mut d) = (o, d); let mut order = 0u32; let eye = d;
    if sky.alt(p) > sky.top { match sky.ends(p, d, 0.0).1 { Some((a, _)) => p = mad(p, d, a * 1.000001 + 1e-4), None => return l } }
    loop {
        // fly to the next real collision, the ground, or out
        let far = sky.ends(p, d, 0.0).1.map_or(0.0, |x| x.1); let ground = sc.hit(p, d, far); let end = ground.unwrap_or(far); let mut t = 0f32; let mut met = None; let mut steps = 0;
        while t < end { steps += 1; if steps > 200_000 { return l } let q = mad(p, d, t); let h = sky.alt(q).max(0.0); if h > sky.top && dot(sky.up(q), d) > 0.0 { break } let (m, seg) = sc.bound(q, d); let c = dot(sky.up(q), d); let seg = seg.min(end - t).min((0.5 * sky.scale(h) / c.abs().max(0.02)).min(0.3 * (2.0 * sky.r * sky.scale(h)).sqrt()));
            let e = mad(q, d, seg); let low = if c >= 0.0 { h } else { let h1 = sky.alt(e); if dot(sky.up(e), d) > 0.0 { let t0 = -c * (sky.r + h); sky.alt(mad(q, d, t0.min(seg))).min(h1) } else { h1 } }; let big = m * bmax(sky.mist).max(1.0) + sky.most(low.max(0.0)); if big <= 1e-12 { t += seg; continue }
            let s = rng.log() / big; if s >= seg { t += seg; continue } t += s; let q = mad(p, d, t); let v = sc.ext(q, 0.0); let (k, e) = kinds(sc, q, v);
            let sum = w[0] + w[1] + w[2] + w[3]; if sum <= 0.0 { return l } let real = ((w[0] * e[0] + w[1] * e[1] + w[2] * e[2] + w[3] * e[3]) / (sum * big)).min(1.0);
            if rng.u() < real { for b in 0..4 { w[b] /= big * real } met = Some((q, k)); break } else { for b in 0..4 { w[b] *= ((big - e[b]) / (big * (1.0 - real))).max(0.0) } } }
        let Some((q, k)) = met else {
            let Some(tg) = ground else { if !way.plain { for b in 0..4 { l[b] += w[b] * sc.night[b] } } return l };
            // ground or sea
            let q = mad(p, d, tg); let (al, n, wet) = sc.soil(q); let v = mul(d, -1.0); if let Some(g) = &sc.ground { if !way.plain { let a = sc.arc(q); let s = g.shine(a[0], a[1]); for b in 0..4 { l[b] += w[b] * s[b] * (1.0 / PI) } } } order += 1; if way.orders > 0 && order > way.orders { return l }
            let q = mad(q, sky.up(q), 2e-4); let up = sky.up(q); let fs = if wet { fresnel(dot(v, n)) } else { 0.0 };
            for s in &sc.suns { let c = dot(n, s.d); if c <= 0.0 || (sc.ground.is_some() && sc.hit(q, s.d, 1e9).is_some()) { continue } let a = sky.sun_bare(q, s.d); if bmax(a) <= 0.0 { continue } let x = clear(sc, q, s.d, 1e9, rng); let gl = if wet { glint(v, s.d, n, sc.waves + 2e-3) } else { 0.0 }; for b in 0..4 { l[b] += w[b] * s.e[b] * a[b] * x[b] * (al[b] * (1.0 - fs) * c / PI + gl) } }
            if !way.plain { spark(sc, q, |_| None, &mut l, &w, Some((n, al)), rng) }
            if wet && rng.u() < 0.5 { let m2 = sc.waves + 2e-3; let r = (m2 * rng.log()).sqrt(); let (u, y) = around(n); let (sp, cp) = (2.0 * PI * rng.u()).sin_cos(); let h = unit(mad(mad(n, u, r * cp), y, r * sp)); let x = dot(v, h); if x <= 0.0 { return l } let i = mad(mul(v, -1.0), h, 2.0 * x); if dot(i, n) <= 1e-3 { return l } let k = 2.0 * fresnel(x) * (x / (dot(n, v).max(1e-3) * dot(h, n))).min(1.3); w = bk(w, k); d = unit(i) }
            else { let c = rng.u().sqrt(); d = turn(n, c, 2.0 * PI * rng.u()); if dot(d, up) <= 1e-4 && sc.ground.is_none() { return l } let k = if wet { 2.0 * (1.0 - fs) } else { 1.0 }; w = bmul(w, bk(al, k)) }
            p = q; if !live(&mut w, rng) { return l } continue
        };
        order += 1; *count = order;
        for s in &sc.suns { let a = sky.sun_bare(q, s.d); if bmax(a) <= 0.0 { continue } let c = dot(d, s.d); let mut j = B0; for i in 0..k.n { if bmax(k.s[i]) > 0.0 { let f = &sky.phase[i]; let v = if way.exact || order == 1 { f.at(c) } else { f.blur(c, if way.tight || dot(eye, s.d) >= 0.82 { 0 } else if order < 5 { 1 } else { 2 }) }; for b in 0..4 { j[b] += k.s[i][b] * v[b] } } }
            // shadow rays that matter little are drawn rarely and count for more
            let y = bmap(|b| w[b] * j[b] * a[b] * s.e[b] * (0.25 / PI)); let keep = if order <= 2 { 1.0 } else { let v = sc.ext(q, 0.0); let g = v[0] + v[1]; if g > 0.5 { 0.35 } else { 1.0 } }; if keep < 1.0 && rng.u() > keep { continue } if sc.ground.as_ref().is_some_and(|g| g.hi > 0.0) && sc.hit(q, s.d, 1e9).is_some() { continue } let x = clear(sc, q, s.d, 1e9, rng); for b in 0..4 { l[b] += y[b] * x[b] / keep } }
        if !way.plain { spark(sc, q, |c| Some(bmap(|b| (0..k.n).map(|i| k.s[i][b] * sky.phase[i].blur(c, 1)[b]).sum::<f32>() * (0.25 / PI))), &mut l, &w, None, rng) } let _ = d;
        if way.orders > 0 && order >= way.orders { return l }
        // turn
        let mut c = [0f32; KA + KINDS]; let mut tot = 0.0; for i in 0..k.n { tot += w[0] * k.s[i][0] + w[1] * k.s[i][1] + w[2] * k.s[i][2] + w[3] * k.s[i][3]; c[i] = tot } if tot <= 0.0 { return l } let u = rng.u() * tot; let i = c[..k.n].iter().position(|x| *x > u).unwrap_or(k.n - 1); let pick = (c[i] - if i > 0 { c[i - 1] } else { 0.0 }) / tot; let (cs, v) = sky.phase[i].draw(rng.u()); let v = if i >= sky.k && order > 2 { [bmean(v); 4] } else { v }; for b in 0..4 { w[b] *= k.s[i][b] * v[b] / pick } d = turn(d, cs, 2.0 * PI * rng.u()); p = q; if !live(&mut w, rng) { return l }
    }
}
/// Ends faint paths fairly.
fn live(w: &mut B, rng: &mut Rng) -> bool { let m = bmax(*w); if m <= 0.0 { return false } if m < 0.1 { if rng.u() > m * 4.0 { return false } *w = bk(*w, 1.0 / (m * 4.0)) } true }
fn spark(sc: &Scene, q: V, ph: impl Fn(f32) -> Option<B>, l: &mut B, w: &B, ground: Option<(V, B)>, rng: &mut Rng) {
    if sc.sparks.is_empty() { return } let n = sc.sparks.len(); let i = (rng.u() * n as f32) as usize; let s = &sc.sparks[i.min(n - 1)]; let c = mad(s.a, sub(s.b, s.a), rng.u()); let v = sub(c, q); let r2 = dot(v, v); let r = r2.sqrt().max(1e-6); let u = mul(v, 1.0 / r); let k = match ground { Some((m, al)) => { let c = dot(m, u); if c <= 0.0 { return } bk(al, c / PI) } None => ph(0.0).unwrap_or(B0) }; if bmax(k) <= 0.0 { return }
    let x = clear(sc, q, u, r, rng); for b in 0..4 { l[b] += w[b] * k[b] * x[b] * s.w[b] * n as f32 / (4.0 * PI * (r2 + GLOW * GLOW)) }
}
/// Starlight followed forward through a cloud that has no ground or air: shares sent up, sent down and lost, with one standard error of the first two.
pub fn shares(sc: &Scene, sun: V, n: u32, per: usize) -> ([f64; 3], f64) { let s = std::sync::Mutex::new(vec![]); let st = sc.step.unwrap(); par(per, |q| { let mut rng = Rng::new(q as u64, 77); let mut o = [0f64; 3]; for _ in 0..n { let mut p = [rng.u() * st.period, 0.0, st.h - 1e-6]; let mut d = mul(sun, -1.0); let mut w = 1f32; loop { let (m, seg) = sc.bound(p, d); let s = rng.log() / m.max(1e-9); if p[2] >= st.h && d[2] > 0.0 { o[0] += w as f64; break } if p[2] <= 0.0 && d[2] < 0.0 { o[1] += w as f64; break } if s >= seg { p = mad(p, d, seg); p[0] = p[0].rem_euclid(st.period); continue } p = mad(p, d, s); let e = sc.ext(p, 0.0)[DROP]; if rng.u() * m >= e { continue } let om = sc.sky.phase[0].omega[0]; o[2] += (w * (1.0 - om)) as f64; w *= om; let (c, v) = sc.sky.phase[0].draw(rng.u()); w *= v[0]; d = turn(d, c, 2.0 * PI * rng.u()); if w < 0.05 { if rng.u() < 0.5 { o[2] -= 0.0; break } w *= 2.0 } } } s.lock().unwrap().push(o.map(|x| x / n as f64)) });
    let v = s.into_inner().unwrap(); let m = [0, 1, 2].map(|k| v.iter().map(|x| x[k]).sum::<f64>() / per as f64); let e = (v.iter().map(|x| (x[0] - m[0]).powi(2)).sum::<f64>() / (per * (per - 1)) as f64).sqrt(); (m, e) }
/// Light of the sparks alone, followed forward from the channel; every scattering and every touch of the ground is joined to the eye. For light that starts deep in
/// cloud, where paths from the eye hardly ever find it. `pix` tells which pixel a place falls in and the pixel's solid angle. Returns sums of power for each pixel.
pub fn forward(sc: &Scene, eye: V, photons: usize, seed: u64, size: usize, pix: impl Fn(V) -> Option<(usize, f32)> + Sync) -> Vec<B> {
    let all = std::sync::Mutex::new(vec![B0; size]); let parts = 64; par(parts, |t| { let mut rng = Rng::new(t as u64, seed); let mut im = vec![B0; size]; let sky = &sc.sky; const JOIN: f32 = 0.15; let total = photons as f32; let ns = sc.sparks.len();
        for _ in 0..photons / parts { let s = &sc.sparks[((rng.u() * ns as f32) as usize).min(ns - 1)]; let mut p = mad(s.a, sub(s.b, s.a), rng.u()); p = mad(p, turn([0.0, 0.0, 1.0], 1.0 - 2.0 * rng.u(), 2.0 * PI * rng.u()), GLOW * rng.u().cbrt()); let mut d = turn([0.0, 0.0, 1.0], 1.0 - 2.0 * rng.u(), 2.0 * PI * rng.u()); let mut w = bk(s.w, ns as f32 / total); let start = bmax(w);
            loop { let far = sky.ends(p, d, 0.0).1.map_or(0.0, |x| x.1); let ground = sc.hit(p, d, far); let end = ground.unwrap_or(far); let mut t = 0f32; let mut met = None;
                while t < end { let q = mad(p, d, t); let h = sky.alt(q).max(0.0); let c = dot(sky.up(q), d); if h > 20.0 && c > 0.0 { t = f32::MAX; break } let (m, seg) = sc.bound(q, d); let seg = seg.min(end - t).min(2.0); let big = m + sky.most((h - 2.0).max(0.0)); let s = rng.log() / big; if s >= seg { t += seg; continue } t += s; let q = mad(p, d, t); let v = sc.ext(q, 0.0); let (k, e) = kinds(sc, q, v); let sum = w[0] + w[1] + w[2] + w[3]; let real = ((w[0] * e[0] + w[1] * e[1] + w[2] * e[2] + w[3] * e[3]) / (sum * big)).min(1.0); if rng.u() < real { for b in 0..4 { w[b] /= big * real } met = Some((q, k)); break } else { for b in 0..4 { w[b] *= ((big - e[b]) / (big * (1.0 - real))).max(0.0) } } }
                if t == f32::MAX { break } let join = |q: V, j: B, im: &mut Vec<B>, rng: &mut Rng| { if let Some((o, om)) = pix(q) { let v = sub(eye, q); let r2 = dot(v, v); let r = r2.sqrt(); let u = mul(v, 1.0 / r); let mut x = clear(sc, q, u, r, rng); if bmax(x) > 0.0 { let mut a = 0f32; let mut tau = B0; while a < r { let st = (0.1 * r).max(0.3).min(r - a).max(1e-4); let e = sky.node(sky.alt(mad(q, u, a + 0.5 * st)).max(0.0)).ext; badd(&mut tau, e, st); a += st } for b in 0..4 { x[b] *= ex(-tau[b]) } badd(&mut im[o], bmul(j, x), 1.0 / (r2 * om)) } } };
                match met { Some((q, k)) => { let mut tot = B0; for i in 0..k.n { badd(&mut tot, k.s[i], 1.0) } if rng.u() < JOIN { let u = unit(sub(eye, q)); let c = dot(d, u); let mut j = B0; for i in 0..k.n { let v = sky.phase[i].blur(c, 1); for b in 0..4 { j[b] += w[b] * k.s[i][b] * v[b] * 0.25 / PI / JOIN } } join(q, j, &mut im, &mut rng) }
                        let mut c = [0f32; KA + KINDS]; let mut sum = 0.0; for i in 0..k.n { sum += w[0] * k.s[i][0] + w[1] * k.s[i][1] + w[2] * k.s[i][2] + w[3] * k.s[i][3]; c[i] = sum } if sum <= 0.0 { break } let u = rng.u() * sum; let i = c[..k.n].iter().position(|x| *x > u).unwrap_or(k.n - 1); let pick = (c[i] - if i > 0 { c[i - 1] } else { 0.0 }) / sum; let (cs, v) = sky.phase[i].draw(rng.u()); let v = if i >= sky.k { [bmean(v); 4] } else { v }; for b in 0..4 { w[b] *= k.s[i][b] * v[b] / pick } d = turn(d, cs, 2.0 * PI * rng.u()); p = q }
                    None => { let Some(tg) = ground else { break }; let q = mad(p, d, tg); let (al, n, wet) = sc.soil(q); let q = mad(q, sky.up(q), 2e-4); let u = unit(sub(eye, q)); let c = dot(n, u); let v = mul(d, -1.0); let fs = if wet { fresnel(dot(v, n)) } else { 0.0 }; if c > 0.0 && dot(sky.up(q), u) > -0.01 { let gl = if wet { glint(u, v, n, sc.waves + 2e-3) / dot(v, n).max(1e-3) * c } else { 0.0 }; let j = bmap(|b| w[b] * (al[b] * (1.0 - fs) * c / PI + gl)); /* power per area falls on; what leaves toward the eye */ let j = bk(j, 1.0); join(q, j, &mut im, &mut rng) } w = bmul(w, al); d = turn(n, rng.u().sqrt(), 2.0 * PI * rng.u()); p = q } }
                let m = bmax(w); if m < 0.05 * start { if rng.u() > 0.3 { break } w = bk(w, 1.0 / 0.3) } } }
        let mut a = all.lock().unwrap(); for (x, y) in a.iter_mut().zip(&im) { badd(x, *y, 1.0) } }); all.into_inner().unwrap()
}
