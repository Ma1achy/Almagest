// source: sky-light truth.rs, exact backward trace, Woodcock 1965 and Kutz et al. 2017
use super::{fresnel, glint};
use crate::door::Fault;
use crate::{base::*, field::*};
// source: sky-light field.rs, spark radius in km
const GLOW: f32 = 0.015;
fn clear(sc: &Scene, p: V, d: V, far: f32, rng: &mut Rng) -> Result<B, Fault> {
    let mut p = p;
    let mut w = B1;
    let mut left = far.min(sc.sky.ends(p, d, 0.0).1.map_or(0.0, |x| x.1));
    let mut n = 0;
    loop {
        let (m, seg) = sc.bound(p, d);
        let seg = seg.min(left);
        if m <= 0.0 {
            left -= seg;
            if left <= 1e-6 {
                return Ok(w);
            }
            p = mad(p, d, seg);
            n += 1;
            if n > 20000 {
                return Err(Fault::InvalidRecord);
            }
            if sc.sky.alt(p) > sc.sky.top {
                return Ok(w);
            }
            continue;
        }
        let mut t = 0f32;
        loop {
            let s = rng.log() / m;
            t += s;
            if t >= seg {
                break;
            }
            let e = sc.ext(mad(p, d, t), 0.0);
            let g = e[DROP] + e[ICE] + e[RAIN];
            for b in 0..4 {
                w[b] *= 1.0 - ((g + e[MIST] * sc.sky.mist[b]) / m).min(1.0)
            }
            let q = bmax(w);
            if q < 0.1 {
                if q <= 0.0 {
                    return Ok(B0);
                }
                if rng.u() > q * 5.0 {
                    return Ok(B0);
                }
                let k = 1.0 / (q * 5.0);
                w = bk(w, k.max(1.0))
            }
        }
        left -= seg;
        if left <= 1e-6 {
            return Ok(w);
        }
        p = mad(p, d, seg);
        n += 1;
        if n > 20000 {
            return Err(Fault::InvalidRecord);
        }
    }
}

struct Kinds {
    s: [B; KA + KINDS],
    n: usize,
}
fn kinds(sc: &Scene, p: V, m: M3) -> (Kinds, B) {
    let k = sc.sky.k;
    let node = sc.sky.node(sc.sky.alt(p));
    let mut s = [B0; KA + KINDS];
    let mut e = node.ext;
    for i in 0..k {
        s[i] = node.sca[i]
    }
    for q in 0..sc.sky.phase.len() - k {
        let c = if q == MIST {
            bk(sc.sky.mist, m[q])
        } else {
            [m[q]; 4]
        };
        badd(&mut e, c, 1.0);
        s[k + q] = bmul(c, sc.sky.phase[k + q].omega)
    }
    (
        Kinds {
            s,
            n: sc.sky.phase.len(),
        },
        e,
    )
}

pub fn radiance(sc: &Scene, o: V, d: V, rng: &mut Rng) -> Result<B, Fault> {
    let sky = &sc.sky;
    let mut l = B0;
    let mut w = B1;
    let (mut p, mut d) = (o, d);
    let mut order = 0u32;
    if sky.alt(p) > sky.top {
        match sky.ends(p, d, 0.0).1 {
            Some((a, _)) => p = mad(p, d, a * 1.000001 + 1e-4),
            None => return Ok(l),
        }
    }
    loop {
        let far = sky.ends(p, d, 0.0).1.map_or(0.0, |x| x.1);
        let ground = sc.hit(p, d, far);
        let end = ground.unwrap_or(far);
        let mut t = 0f32;
        let mut met = None;
        let mut steps = 0;
        while t < end {
            steps += 1;
            if steps > 200_000 {
                return Err(Fault::InvalidRecord);
            }
            let q = mad(p, d, t);
            let h = sky.alt(q).max(0.0);
            if h > sky.top && dot(sky.up(q), d) > 0.0 {
                break;
            }
            let (m, seg) = sc.bound(q, d);
            let c = dot(sky.up(q), d);
            let seg = seg
                .min(end - t)
                .min((0.5 * sky.scale(h) / c.abs().max(0.02)).min(0.3 * (2.0 * sky.r * sky.scale(h)).sqrt()));
            let e = mad(q, d, seg);
            let low = if c >= 0.0 {
                h
            } else {
                let h1 = sky.alt(e);
                if dot(sky.up(e), d) > 0.0 {
                    let t0 = -c * (sky.r + h);
                    sky.alt(mad(q, d, t0.min(seg))).min(h1)
                } else {
                    h1
                }
            };
            let big = m * bmax(sky.mist).max(1.0) + sky.most(low.max(0.0));
            if big <= 1e-12 {
                t += seg;
                continue;
            }
            let s = rng.log() / big;
            if s >= seg {
                t += seg;
                continue;
            }
            t += s;
            let q = mad(p, d, t);
            let v = sc.ext(q, 0.0);
            let (k, e) = kinds(sc, q, v);
            let sum = w[0] + w[1] + w[2] + w[3];
            if sum <= 0.0 {
                return Ok(l);
            }
            let real = ((w[0] * e[0] + w[1] * e[1] + w[2] * e[2] + w[3] * e[3]) / (sum * big)).min(1.0);
            if rng.u() < real {
                for b in 0..4 {
                    w[b] /= big * real
                }
                met = Some((q, k));
                break;
            } else {
                for b in 0..4 {
                    w[b] *= ((big - e[b]) / (big * (1.0 - real))).max(0.0)
                }
            }
        }
        let Some((q, k)) = met else {
            let Some(tg) = ground else {
                {
                    for b in 0..4 {
                        l[b] += w[b] * sc.night[b]
                    }
                }
                return Ok(l);
            };

            let q = mad(p, d, tg);
            let (al, n, wet) = sc.soil(q);
            let v = mul(d, -1.0);
            if let Some(g) = &sc.ground {
                {
                    let a = sc.arc(q);
                    let s = g.shine(a[0], a[1]);
                    for b in 0..4 {
                        l[b] += w[b] * s[b] * (1.0 / PI)
                    }
                }
            }
            order += 1;
            let q = mad(q, sky.up(q), 2e-4);
            let up = sky.up(q);
            let fs = if wet { fresnel(dot(v, n)) } else { 0.0 };
            for s in &sc.suns {
                let c = dot(n, s.d);
                if c <= 0.0 || (sc.ground.is_some() && sc.hit(q, s.d, 1e9).is_some()) {
                    continue;
                }
                let a = sky.sun_bare(q, s.d);
                if bmax(a) <= 0.0 {
                    continue;
                }
                let x = clear(sc, q, s.d, 1e9, rng)?;
                let gl = if wet {
                    glint(v, s.d, n, sc.waves + 2e-3)
                } else {
                    0.0
                };
                for b in 0..4 {
                    l[b] += w[b] * s.e[b] * a[b] * x[b] * (al[b] * (1.0 - fs) * c / PI + gl)
                }
            }
            {
                spark(sc, q, |_| None, &mut l, &w, Some((n, al)), rng)?
            }
            if wet && rng.u() < 0.5 {
                let m2 = sc.waves + 2e-3;
                let r = (m2 * rng.log()).sqrt();
                let (u, y) = around(n);
                let (sp, cp) = (2.0 * PI * rng.u()).sin_cos();
                let h = unit(mad(mad(n, u, r * cp), y, r * sp));
                let x = dot(v, h);
                if x <= 0.0 {
                    return Ok(l);
                }
                let i = mad(mul(v, -1.0), h, 2.0 * x);
                if dot(i, n) <= 1e-3 {
                    return Ok(l);
                }
                let k = 2.0 * fresnel(x) * (x / (dot(n, v).max(1e-3) * dot(h, n))).min(1.3);
                w = bk(w, k);
                d = unit(i)
            } else {
                let c = rng.u().sqrt();
                d = turn(n, c, 2.0 * PI * rng.u());
                if dot(d, up) <= 1e-4 && sc.ground.is_none() {
                    return Ok(l);
                }
                let k = if wet { 2.0 * (1.0 - fs) } else { 1.0 };
                w = bmul(w, bk(al, k))
            }
            p = q;
            if !live(&mut w, rng) {
                return Ok(l);
            }
            continue;
        };
        order += 1;

        for s in &sc.suns {
            let a = sky.sun_bare(q, s.d);
            if bmax(a) <= 0.0 {
                continue;
            }
            let c = dot(d, s.d);
            let mut j = B0;
            for i in 0..k.n {
                if bmax(k.s[i]) > 0.0 {
                    let f = &sky.phase[i];
                    let v = f.at(c);
                    for b in 0..4 {
                        j[b] += k.s[i][b] * v[b]
                    }
                }
            }

            let y = bmap(|b| w[b] * j[b] * a[b] * s.e[b] * (0.25 / PI));
            let keep = if order <= 2 {
                1.0
            } else {
                let v = sc.ext(q, 0.0);
                let g = v[0] + v[1];
                if g > 0.5 {
                    0.35
                } else {
                    1.0
                }
            };
            if keep < 1.0 && rng.u() > keep {
                continue;
            }
            if sc.ground.as_ref().is_some_and(|g| g.hi > 0.0) && sc.hit(q, s.d, 1e9).is_some() {
                continue;
            }
            let x = clear(sc, q, s.d, 1e9, rng)?;
            for b in 0..4 {
                l[b] += y[b] * x[b] / keep
            }
        }
        {
            spark(
                sc,
                q,
                |c| {
                    Some(bmap(|b| {
                        (0..k.n).map(|i| k.s[i][b] * sky.phase[i].at(c)[b]).sum::<f32>() * (0.25 / PI)
                    }))
                },
                &mut l,
                &w,
                None,
                rng,
            )?
        }

        let mut c = [0f32; KA + KINDS];
        let mut tot = 0.0;
        for i in 0..k.n {
            tot += w[0] * k.s[i][0] + w[1] * k.s[i][1] + w[2] * k.s[i][2] + w[3] * k.s[i][3];
            c[i] = tot
        }
        if tot <= 0.0 {
            return Ok(l);
        }
        let u = rng.u() * tot;
        let i = c[..k.n].iter().position(|x| *x > u).unwrap_or(k.n - 1);
        let pick = (c[i] - if i > 0 { c[i - 1] } else { 0.0 }) / tot;
        let (cs, v) = sky.phase[i].draw(rng.u());
        let v = if i >= sky.k && order > 2 { [bmean(v); 4] } else { v };
        for b in 0..4 {
            w[b] *= k.s[i][b] * v[b] / pick
        }
        d = turn(d, cs, 2.0 * PI * rng.u());
        p = q;
        if !live(&mut w, rng) {
            return Ok(l);
        }
    }
}

fn live(w: &mut B, rng: &mut Rng) -> bool {
    let m = bmax(*w);
    if m <= 0.0 {
        return false;
    }
    if m < 0.1 {
        if rng.u() > m * 4.0 {
            return false;
        }
        *w = bk(*w, 1.0 / (m * 4.0))
    }
    true
}
fn spark(
    sc: &Scene,
    q: V,
    ph: impl Fn(f32) -> Option<B>,
    l: &mut B,
    w: &B,
    ground: Option<(V, B)>,
    rng: &mut Rng,
) -> Result<(), Fault> {
    if sc.sparks.is_empty() {
        return Ok(());
    }
    let n = sc.sparks.len();
    let i = (rng.u() * n as f32) as usize;
    let s = &sc.sparks[i.min(n - 1)];
    let c = mad(s.a, sub(s.b, s.a), rng.u());
    let v = sub(c, q);
    let r2 = dot(v, v);
    let r = r2.sqrt().max(1e-6);
    let u = mul(v, 1.0 / r);
    let k = match ground {
        Some((m, al)) => {
            let c = dot(m, u);
            if c <= 0.0 {
                return Ok(());
            }
            bk(al, c / PI)
        }
        None => ph(0.0).ok_or(Fault::InvalidRecord)?,
    };
    if bmax(k) <= 0.0 {
        return Ok(());
    }
    let x = clear(sc, q, u, r, rng)?;
    for b in 0..4 {
        l[b] += w[b] * k[b] * x[b] * s.w[b] * n as f32 / (4.0 * PI * (r2 + GLOW * GLOW))
    }
    Ok(())
}
