impl Form {
    fn face(&self, o: &mut String, h: &Head) {
        let l = h.len;
        let (d, w, md, mw) = (h.deep * l * 0.5, h.wide * l * 0.5, h.muz_deep * l * 0.5, h.muz_wide * l * 0.5);
        let s = h.stop;
        let off = |t: f64| -h.droop * l * ((t - s).max(0.0) / (1.0 - s)).powi(2);
        let nr = if self.neck > 0.0 { self.neck_r.1 } else { d };
        let sec = |t: f64, u: f64, dn: f64, w: f64, e: &str| {
            format!("  head {} {} {} {} {e} f={}\n", n(t), n(u), n(dn), n(w), n(off(t)))
        };
        *o += &format!("loft skull k={}\n", n(0.05 * l));
        *o += &sec(-0.04, (nr * 0.8).min(d), nr.min(d * 1.1), (nr * 0.85).min(w), "");
        *o += &sec(s * 0.40, d * (0.98 + 0.9 * h.dome.max(-0.3)), d * 0.92, w * 0.92, "2.1 2.2");
        *o += &sec(s * 0.85, d * (1.0 + 0.7 * h.dome.max(-0.3)), d * 1.02, w, "2.2 2.2");
        let b = s + (1.0 - s) * 0.30;
        *o += &sec(b, md + (d - md) * 0.42, md * 0.98 + (d - md) * 0.45, mw + (w - mw) * 0.34, "2.1 2.1");
        *o += &sec(s + (1.0 - s) * 0.68, md * 0.96, md * 0.98, mw * 0.98, "2.2 2.2");
        *o += &sec(0.93, md * 0.80, md * 0.82, mw * 0.92, "2.4 2.3");
        *o += &sec(1.0, md * 0.42, md * 0.48, mw * 0.62, "2.4 2.4");
        let ey = |i: usize| -> (f64, f64, f64) {
            let t = h.eye_at - 0.20 * i as f64 * s.max(0.3);
            let f = d * h.eye_up;
            let u = (h.eye_up).clamp(-0.95, 0.95);
            let across = if t < s { w } else { mw + (w - mw) * (1.0 - (t - s) / (1.0 - s)).clamp(0.0, 1.0) };
            (t, f, across * (1.0 - u * u).sqrt())
        };
        for i in 0..h.eyes {
            let (t, f, x) = ey(i);
            let r = h.eye_r * [1.0, 0.62, 0.45][i.min(2)];
            if h.face == Face::Hammer {
                continue;
            }
            *o += &format!(
                "eye eye{i}~ head {} {} {} r={} yaw={} pitch=8 tilt=-6 open=1 h=.56,.46 lid={}\n",
                n(t),
                n(f),
                n((x - 0.42 * r).max(0.2 * r)),
                n(r),
                n(h.eye_ahead),
                n(r * 0.14)
            );
            *o += &format!(
                "knob brow{i}~ head {} {} {} r={} k={}\n",
                n(t - 0.02),
                n(f + r * 0.85),
                n(x - 0.25 * r),
                ns(&[r * 1.35, r * 0.55, r * 0.6]),
                n(r * 0.8)
            );
        }
        let gr = |o: &mut String, y: f64, back: f64, deep: f64| {
            let m = |t: f64, k: f64| {
                let q = ((t - s) / (1.0 - s)).clamp(0.0, 1.0);
                let wd = w + (mw - w) * q.powf(0.6);
                format!("head {} {} {}", n(t), n(off(t) + y * (d + (md - d) * q)), n(wd * k))
            };
            *o += &format!(
                "groove lip~ head 1.0 {} 0 : {} : {} : {} w={} t={} tend=.0,.25 roll=90 k={}\n",
                n(off(1.0) + y * md),
                m(0.92, 0.86),
                m(0.5 * (0.92 + back), 0.97),
                m(back, 0.98),
                n(deep * 2.0),
                n(deep),
                n(deep * 0.7)
            );
        };
        if h.casque > 0.05 {
            let c = h.casque;
            *o += &format!("loft casque kind=bone k={}\n  head {} {} {} {} f={}\n  head {} {} {} {} f={}\n  head {} {} {} {} f={}\n  head {} {} {} {} f={}\n", n(0.05 * l), n(-0.10 * c), n(0.02 * l), n(0.02 * l), n(0.02 * l), n(d * (0.9 + 1.5 * c)), n(s * 0.35), n(0.10 * l * c), n(0.16 * l), n(0.045 * l), n(d * (0.9 + 1.0 * c)), n(s * 1.0), n(0.07 * l * c), n(0.12 * l), n(0.045 * l), n(d * (0.8 + 0.6 * c)), n(s + (1.0 - s) * 0.45), n(0.012 * l), n(0.04 * l), n(0.025 * l), n(md * 0.9));
        }
        match h.face {
            Face::Muzzle => {
                gr(o, -0.34, s + (1.0 - s) * (1.0 - h.gape), 0.012 * l);
                *o += &format!(
                    "cut nostril~ k={}\n  head .985 {} {} {} f={} o={}\n  head .93 {} {} {} f={} o={}\n",
                    n(0.012 * l),
                    n(0.018 * l),
                    n(0.022 * l),
                    n(0.016 * l),
                    n(off(0.98) + 0.25 * md),
                    n(mw * 0.62),
                    n(0.012 * l),
                    n(0.014 * l),
                    n(0.018 * l),
                    n(off(0.93) + 0.40 * md),
                    n(mw * 0.86)
                );
            }
            Face::Beak => {
                gr(o, -0.10, s + 0.12 * (1.0 - s), 0.010 * l);
                *o += &format!(
                    "horn bill head {} {} 0 len={} r={} dir=-6 curve={} flat={}\n",
                    n(s + (1.0 - s) * 0.45),
                    n(off(s + (1.0 - s) * 0.45)),
                    n(l * (1.0 - s) * 0.86),
                    n(md * 1.10),
                    n(-30.0 - 90.0 * h.droop),
                    n((mw / md).clamp(0.5, 1.8))
                );
            }
            Face::Tube => {
                *o += &format!(
                    "cut mouth k={}\n  head 1.03 {a} {a} {a} f={f}\n  head .96 {b} {b} {b} f={f}\n",
                    n(0.01 * l),
                    a = n(md * 0.45),
                    b = n(md * 0.28),
                    f = n(off(1.0))
                );
            }
            Face::Tongs => {
                *o += &format!("claw tong~ head {} {} {} len={} r={} dir=-6,20 curve=-24 flat=1.5\nclaw tongb~ head {} {} {} len={} r={} dir=-20,12 curve=-20 flat=1\n", n(s + 0.35 * (1.0 - s)), n(-0.25 * md), n(mw * 0.8), n(0.44 * l * (0.6 + h.gape)), n(0.40 * md.max(0.05 * l)), n(s + 0.5 * (1.0 - s)), n(-0.6 * md), n(mw * 0.5), n(0.36 * l), n(0.24 * md.max(0.05 * l)));
            }
            Face::Comb => {
                gr(o, -0.25, s + 0.1 * (1.0 - s), 0.012 * l);
                let c = 9;
                for i in 0..c {
                    let q = i as f64 / (c - 1) as f64;
                    let t = s + (1.0 - s) * (0.16 + 0.80 * q);
                    *o += &format!(
                        "claw comb{i}~ head {} {} {} len={} r={} dir=-100,-6 curve=20\n",
                        n(t),
                        n(off(t) - 0.45 * md),
                        n(mw * 0.80),
                        n(l * h.gape * (0.22 + 0.16 * (q * 3.1).sin())),
                        n(0.014 * l)
                    );
                }
            }
            Face::Hammer => {
                let x = w * 1.0;
                let a = 0.9 * l * h.wide.max(0.5);
                *o += &format!("bone horn-a~ head len={} dir=-15 splay=74 from={},{},{} range=0,0,0,0,0,0\nloft hammer~ k={}\n  horn-a -.2 {} {} {}\n  horn-a .5 {} {} {}\n  horn-a .92 {} {} {}\n", n(a), n(s * 0.8), n(0.15 * d), n(x * 0.3), n(0.10 * l), n(d * 0.62), n(d * 0.62), n(d * 0.75), n(d * 0.38), n(d * 0.40), n(d * 0.55), n(d * 0.40), n(d * 0.42), n(d * 0.46));
                *o += &format!(
                    "eye eye0~ horn-a~ .95 0 0 r={} yaw=20 pitch=0 open=1 h=.56,.46 lid={}\n",
                    n(h.eye_r * 0.95),
                    n(h.eye_r * 0.14)
                );
                gr(o, -0.30, s + 0.3 * (1.0 - s), 0.012 * l);
            }
        }
        if h.ear > 0.0 {
            *o += &format!(
                "ear ear~ head {} {} {} len={} wide={} roll=150,95,55 bend=.12 tip=1.2\n",
                n(s * 0.18),
                n(d * 0.62),
                n(w * 0.62),
                n(h.ear),
                n(h.ear * h.ear_wide)
            );
            *o = o.replace("ear ear~ head", &format!("bone ear-b~ head from={},{},{} len={} dir={} splay={} front=.62,.60,.05 range=0,0,0,0,0,0\near ear~ ear-b~ 0 0 0 #", n(s * 0.18), n(d * 0.62), n(w * 0.62), n(h.ear), n(self.head_dip + 140.0), n(h.ear_out))).replace(&format!("# {} {} {} len=", n(s * 0.18), n(d * 0.62), n(w * 0.62)), "len=");
        }
    }
}
