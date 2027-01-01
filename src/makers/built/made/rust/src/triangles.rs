#[no_mangle]
pub extern "C" fn run(i: usize, a: usize, b: usize, cell: f64) -> i32 {
    status(|| {
        if !cell.is_finite() {
            return Err(Fault::InvalidRecord);
        }
        let set = &held()?.set;
        let clear = panes(set);
        let (l, all): (Vec<u16>, Vec<crate::less::Tri>) = both!(set, s, _c => {
            let t = s.meshes.get(i).and_then(|m| m.t.get(a..b)).ok_or(Fault::InvalidIndex)?;
            (skins(t.iter().map(|t| (t.mat, t.p)), &clear).into_keys().collect(), t.iter().filter(|t| !clear[t.mat as usize] && t.shows(cell.abs())).map(|t| (t.p, t.n, t.uv, t.mat)).collect())
        });
        let all = if cell > 0.0 { crate::less::less(all, cell as f32) } else { all };
        let o = out();
        for t in &all {
            for p in t.0 {
                o.s(&p)
            }
            for n in t.1 {
                o.push(packed(n))
            }
            for q in t.2 {
                o.s(&q)
            }
            let (stuff, twin) = (t.3 & !crate::less::HAS_BACK_SKIN, t.3 & crate::less::HAS_BACK_SKIN != 0);
            let at = l.binary_search(&stuff).expect("each triangle retains a material from the sorted input palette") as u32;
            o.push(at | (twin as u32) << 31)
        }
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn skin(i: usize, from: usize, nth: usize, u: f64, w: f64, foot: f64, seed_low: u32, seed_high: u32) -> i32 {
    status(|| {
        if ![u, w, foot].iter().all(|v| v.is_finite()) {
            return Err(Fault::InvalidRecord);
        }
        let seed = (seed_high as u64) << 32 | seed_low as u64;
        let clear = panes(&held()?.set);
        let k = both!(&held()?.set, s, _c => { let t = &s.meshes.get(i).ok_or(Fault::InvalidIndex)?.t; (from..t.len()).filter(|q| !clear[t[*q].mat as usize] && t[*q].shows(0.0)).nth(nth).ok_or(Fault::InvalidIndex)? });
        let o = out();
        macro_rules! ask {
            ($s:expr, $m:ident) => {{
                use crate::$m::{math::*, mats::*};
                let t = &$s.meshes[i].t[k];
                let d = |q: [f32; 3]| v(q[0] as f64, q[1] as f64, q[2] as f64);
                let p = t.p.map(d);
                let n = t.n.map(d);
                let local = p[0] * (1.0 - u - w) + p[1] * u + p[2] * w;
                let (e1, e2) = (p[1] - p[0], p[2] - p[0]);
                let ng = e1.cross(e2).norm();
                let n = (n[0] * (1.0 - u - w) + n[1] * u + n[2] * w).norm();
                let n = if n.dot(ng) < 0.0 { -n } else { n };
                let g = |j: usize| (t.uv[j][0] as f64, t.uv[j][1] as f64);
                let (a, b, c) = (g(0), g(1), g(2));
                let (du1, dv1, du2, dv2) = (b.0 - a.0, b.1 - a.1, c.0 - a.0, c.1 - a.1);
                let det = du1 * dv2 - du2 * dv1;
                let (tu, tv) =
                    if det.abs() > 1e-20 { ((e1 * dv2 - e2 * dv1) / det, (e2 * du1 - e1 * du2) / det) } else { frame(ng) };
                let uv = (a.0 * (1.0 - u - w) + b.0 * u + c.0 * w, a.1 * (1.0 - u - w) + b.1 * u + c.1 * w);
                let s = crate::$m::skin::skin(
                    &$s.mats[t.mat as usize],
                    &Band::new(BandKind::Visible),
                    local,
                    uv,
                    tu.norm(),
                    tv.norm(),
                    ng,
                    n,
                    foot,
                    seed,
                );
                for q in [s.rho, s.f0] {
                    for j in 0..3 {
                        o.wide(q.at(j))
                    }
                }
                o.wide(s.metal as u8 as f64);
                o.wide(s.rough);
                for q in [s.n, s.glow] {
                    for j in 0..3 {
                        o.wide(q.at(j))
                    }
                }
                for x in [s.temp, s.thru, s.dust as u8 as f64, s.clear as u8 as f64] {
                    o.wide(x)
                }
            }};
        }
        match &held()?.set {
            Set::Base(s, _) => ask!(s, base),
            Set::Craft(s, _) => ask!(s, craft),
        };
        Ok(())
    })
}
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn waves() -> i32 {
    status(|| {
        let input = String::from_utf8(unsafe { GIVEN.clone() }).map_err(|_| Fault::InvalidRecord)?;
        let a = input
            .split_whitespace()
            .map(|v| v.parse::<f32>())
            .collect::<Result<Vec<_>, _>>()
            .map_err(|_| Fault::InvalidRecord)?;
        if a.len() < 6 || (a.len() - 6) % 3 != 0 || !a.iter().all(|x| x.is_finite()) {
            return Err(Fault::InvalidRecord);
        }
        out().extend(crate::sea::list(&a).bytes().map(u32::from));
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn births(t: f64, from: f64, to: f64) -> i32 {
    status(|| {
        if ![t, from, to].iter().all(|x| x.abs() < 1e5) {
            return Err(Fault::InvalidRecord);
        }
        let id = String::from_utf8(unsafe { GIVEN.clone() }).map_err(|_| Fault::InvalidRecord)?;
        crate::request::record("craft", &id)?;
        let born = crate::craft::staging::births_of(&id, t, from, to).ok_or(Fault::InvalidRecord)?;
        let o = out();
        for l in born {
            let b = l.born;
            for x in [l.engine as f64, b.t, b.p.0, b.p.1, b.p.2, b.off.0, b.off.1, b.off.2, b.grow, b.wide, b.stuff, l.long, l.until, l.burnt] {
                o.wide(x)
            }
        }
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn burners() -> i32 {
    status(|| {
        let id = String::from_utf8(unsafe { GIVEN.clone() }).map_err(|_| Fault::InvalidRecord)?;
        crate::request::record("craft", &id)?;
        let all = crate::craft::staging::burners_of(&id).ok_or(Fault::InvalidRecord)?;
        let o = out();
        for x in all.iter().flat_map(crate::fume::burner) {
            o.wide(x)
        }
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn legs(until: f64) -> i32 {
    status(|| {
        if !(until > 0.0 && until < 1e5) {
            return Err(Fault::InvalidRecord);
        }
        let id = String::from_utf8(unsafe { GIVEN.clone() }).map_err(|_| Fault::InvalidRecord)?;
        crate::request::record("craft", &id)?;
        let (flight, legs) = crate::craft::staging::legs_of(&id, until).ok_or(Fault::InvalidRecord)?;
        let o = out();
        for x in [flight.air.r, flight.air.mu(), flight.air.turn] {
            o.wide(x)
        }
        for leg in legs {
            o.wide(leg.bodies.iter().map(|b| (1u32 << b) as f64).sum());
            o.wide(leg.down as u8 as f64);
            o.wide(leg.knots.len() as f64);
            for k in leg.knots {
                for x in [k.t, k.at.0, k.at.1, k.at.2, k.go.0, k.go.1, k.go.2].into_iter().chain(k.turned) {
                    o.wide(x)
                }
            }
        }
        Ok(())
    })
}
