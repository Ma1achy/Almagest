use super::*;

impl<'a> Make<'a> {
    pub fn fill(&mut self, zone: Zone, reach: f32) {
        let top = self.s.at[2];
        let z = self.zone;
        let up = 0.0f32;
        let ws = self.w.slim();
        let sea = self.place(zone);
        self.sea = Some(sea.clone());
        let lucky = self.lucky;
        let patch = |l: f32, s: u32, a: f32, b: f32| {
            move |x: f32, y: f32| {
                smooth(a, b, grad2(x / l, y / l, s) + 0.45 * grad2(x / (0.33 * l), y / (0.33 * l), s ^ 5))
            }
        };
        match zone {
            Zone::Shallows => {
                let (p1, _) = self.plant(z, 1);
                let (p2, _) = self.plant(z, 2);
                let c = catchers(self.w, &self.s.for_life, z, 3);
                let b1 = self.builder(&c, 0.05, 1);
                let gold = [Dye(440.0, 55.0, 2.6), Dye(500.0, 40.0, 1.2)];
                let b2 = self.builder(&gold, 0.05, 2);
                let plum = [Dye(550.0, 50.0, 2.6), Dye(490.0, 30.0, 0.8)];
                let b3 = self.builder(&plum, 0.06, 3);
                self.reefs(
                    reach,
                    0.86,
                    &sea,
                    &patch(9.0, 21, -0.5, 0.2),
                    &[c.clone(), gold.to_vec(), plum.to_vec()],
                    p1,
                    b2,
                );
                self.sow(reach, 0.7, 12, &patch(7.0, 22, -0.3, 0.3), &mut |s, x, y, q| {
                    if let Some((p, n, k)) = s.ground(x, y, -0.6) {
                        if k == 0 || !s.clear_of_eye(p, 1.6) {
                            return;
                        }
                        let i = (q.u() * 5.0) as u32;
                        let size = r(q, 0.35, 1.25) * ws;
                        let h =
                            if frac(hash((x / 5.0) as i32, (y / 5.0) as i32, 2, 5)) < 0.5 { b2 } else { b3 };
                        let m = s.shape(20 + h.stem as u32, i, p, size, &|e, q| {
                            fan(1.0, [1.0, 0.25, 0.0], h, e, q)
                        });
                        let a = 0.35 + 0.4 * q.n() as f32;
                        s.life.put(m, Place::new(p, mix3([0.0, 0.0, 1.0], n, 0.4), a, size), i);
                    }
                });
                self.sow(reach, 1.6, 13, &patch(10.0, 23, -0.1, 0.35), &mut |s, x, y, q| {
                    if let Some((p, _, _)) = s.ground(x, y, -0.6) {
                        if !s.clear_of_eye(p, 4.5) {
                            return;
                        }
                        let i = (q.u() * 4.0) as u32;
                        let size = (0.25 + 1.2 * (q.u() as f32).powf(1.8)) * ws;
                        let m = s.shape(40, i, p, size, &|e, q| {
                            let k = Basket {
                                high: 1.0,
                                wide: r(q, 0.18, 0.34),
                                cords: 11 + (q.u() * 9.0) as usize,
                                turns: r(q, 0.25, 0.7),
                                rings: 9 + (q.u() * 8.0) as usize,
                                cord: 0.011,
                                belly: r(q, 0.35, 0.7),
                                flare: r(q, -0.1, 0.45),
                                lean: 0.08,
                            };
                            basket(&k, b1, e, q)
                        });
                        s.life.put(
                            m,
                            Place::new(add(p, [0.0, 0.0, 1.0], -0.03), [0.0, 0.0, 1.0], x, size),
                            i,
                        );
                    }
                });
                self.sow(reach * 0.7, 0.24, 14, &patch(4.0, 24, -0.25, 0.3), &mut |s, x, y, q| {
                    if let Some((p, n, k)) = s.ground(x, y, -0.6) {
                        if !s.clear_of_eye(p, 1.1) {
                            return;
                        }
                        let i = (q.u() * 6.0) as u32;
                        let size = r(q, 0.10, 0.34);
                        let h = if k == 0 { p2 } else { p1 };
                        let f = s.flow;
                        let m = s.shape(60 + h.blade as u32, i, p, size, &|e, q| {
                            tuft(1.0, 26, if i % 2 == 0 { 0.09 } else { 0.03 }, f, h.blade, e, q)
                        });
                        s.life.put(
                            m,
                            Place::new(p, mix3([0.0, 0.0, 1.0], n, 0.35), 0.4 * q.n() as f32, size),
                            i,
                        );
                    }
                });
                self.fauna(&sea, lucky);
            }
            Zone::Stalks => {
                let (p1, _) = self.plant(5.0, 1);
                let (p2, _) = self.plant(16.0, 2);
                let c = catchers(self.w, &self.s.for_life, z, 3);
                let b1 = self.builder(&c, 0.06, 1);
                self.sow(reach, 1.75, 51, &patch(15.0, 61, -0.38, 0.12), &mut |s, x, y, q| {
                    if let Some((p, _, _)) = s.ground(x, y, -8.0) {
                        if (x - s.s.at[0]).hypot(y - s.s.at[1]) < 2.6 {
                            return;
                        }
                        let high = (up - p[2]).max(2.0);
                        let young = q.u() < 0.18;
                        let hh = if young { high * r(q, 0.25, 0.8) } else { high };
                        let lv = ((hh / 1.5).round() * 1.5).max(1.5);
                        let i = (q.u() * 7.0) as u32 + 10 * lv as u32;
                        let f = s.flow;
                        let k = Stalk {
                            high: lv,
                            thick: 0.030 * r(q, 0.9, 1.1),
                            gap: [0.55, 0.13],
                            blades: [1.0, 2.6],
                            blade: [0.85, 0.125],
                            float: 0.040,
                            lean: 0.24,
                            trail: if young { 0.0 } else { 4.2 },
                            ruffle: 0.20,
                            bare: 0.10,
                        };
                        let m = s.shape(100, i, [p[0], p[1], p[2].max(s.s.at[2]).min(-1.0)], 1.0, &|e, q| {
                            stalk(&k, if young { 1e3 } else { lv }, f, p1, e, q)
                        });
                        let mut pl =
                            Place::new([p[0], p[1], p[2] - 0.05 + (hh - lv)], [0.0, 0.0, 1.0], 0.0, 1.0);
                        let a = r(q, -0.35, 0.35);
                        pl.x = [a.cos(), a.sin(), 0.0];
                        pl.y = [-a.sin(), a.cos(), 0.0];
                        s.life.put(m, pl, hash(x as i32, y as i32, 1, 1));
                    }
                });
                self.sow(reach * 0.7, 1.3, 52, &patch(6.0, 62, -0.2, 0.3), &mut |s, x, y, q| {
                    if let Some((p, n, k)) = s.ground(x, y, -8.0) {
                        if !s.clear_of_eye(p, 1.5) {
                            return;
                        }
                        let i = (q.u() * 6.0) as u32;
                        let size = r(q, 0.4, 1.3);
                        let f = s.flow;
                        if k > 0 && q.u() < 0.35 {
                            let m = s.shape(120, i, p, size, &|e, q| fan(1.0, [1.0, 0.25, 0.0], b1, e, q));
                            s.life.put(m, Place::new(p, n, 0.3, size), i);
                        } else {
                            let m = s.shape(121, i, p, size, &|e, q| tuft(1.0, 22, 0.10, f, p2.blade, e, q));
                            s.life.put(m, Place::new(p, [0.0, 0.0, 1.0], 0.0, size), i);
                        }
                    }
                });
                self.fauna(&sea, lucky);
                self.diver([13.0, -3.6, top - 0.3], [0.8, 0.6, 0.1], 0.0);
            }
            Zone::Rafts => {
                let (p1, _) = self.plant(2.0, 4);
                let pale = [Dye(430.0, 60.0, 1.0), Dye(530.0, 60.0, 0.5)];
                let root = self.builder(&pale, 0.10, 6);
                let rp = Parts { stem: root.stem, blade: p1.stem, bulb: root.bulb, tip: root.tip };
                let mp = Parts {
                    stem: self.life.hide(Hide {
                        size: 0.35,
                        much: 0.5,
                        grain: 0.03,
                        deep: 0.5,
                        ..{
                            let a = self.flesh(&pale, 0.35, 0.4);
                            let b = self.flesh(&[Dye(430.0, 60.0, 2.0), Dye(550.0, 50.0, 1.4)], 0.5, 0.4);
                            Hide::new(a, b)
                        }
                    }),
                    ..p1
                };
                self.sow(
                    reach * 1.3,
                    11.0,
                    71,
                    &|x, y| 0.55 + 0.9 * grad2(x / 31.0, y / 31.0, 81),
                    &mut |s, x, y, q| {
                        let i = (q.u() * 5.0) as u32;
                        let size = r(q, 2.2, 6.4);
                        let c = [x, y, 0.0];
                        let m = s.shape(200, i, [x, y, -1.0], size / 4.0, &|e, q| mat(4.0, 0.55, mp, e, q));
                        let turn = r(q, 0.0, TAU);
                        s.life.put(m, Place::new(c, [0.0, 0.0, 1.0], turn, size / 4.0), i);
                        let rim = (size * 26.0) as usize;
                        for k in 0..rim {
                            let a = TAU * (k as f32 + r(q, 0.0, 1.0)) / rim as f32;
                            let ro = size * r(q, 0.62, 0.92);
                            let p = [x + ro * a.cos(), y + ro * a.sin(), -0.03 * size * r(q, 0.2, 1.0)];
                            if !s.clear_of_eye(p, 1.5) {
                                continue;
                            }
                            let j = (q.u() * 7.0) as u32;
                            let l = r(q, 0.25, 1.0).powi(2) * 1.5 + 0.2;
                            let f = s.flow;
                            let m = s.shape(230, j, p, l, &|e, q| {
                                let mut m = tuft(1.0, 9, 0.07, mul(f, 1.4), mp.blade, e, q);
                                for v in m.p.iter_mut() {
                                    v[2] = -v[2];
                                }
                                for v in m.n.iter_mut() {
                                    v[2] = -v[2];
                                }
                                m
                            });
                            s.life.put(m, Place::new(p, [0.0, 0.0, 1.0], r(q, -0.4, 0.4), l), j + 7 * i);
                        }
                        let count = (size * size * 1.25) as usize;
                        for _ in 0..count {
                            let a = r(q, 0.0, TAU);
                            let ro = size * 0.72 * (q.u() as f32).powf(0.55);
                            let p = [
                                x + ro * a.cos(),
                                y + ro * a.sin(),
                                -0.10 * size * (1.0 - (ro / size).powi(4)) * 0.9,
                            ];
                            if !s.clear_of_eye(p, 2.0) {
                                continue;
                            }
                            let j = (q.u() * 9.0) as u32;
                            let l = (r(q, 0.12, 1.0).powi(2) * 9.0 + 0.5) * (1.25 - 0.8 * ro / size);
                            let f = s.flow;
                            let m =
                                s.shape(210, j, [p[0], p[1], (p[2] - 0.5 * l).max(s.s.at[2])], l, &|e, q| {
                                    roots(1.0, 0.0060, mul(f, 0.7), rp, e, q)
                                });
                            let mut pl = Place::new(p, [0.0, 0.0, 1.0], 0.0, l);
                            let b = r(q, -0.5, 0.5);
                            pl.x = [b.cos(), b.sin(), 0.0];
                            pl.y = [-b.sin(), b.cos(), 0.0];
                            s.life.put(m, pl, j + 31 * i);
                        }
                    },
                );
                self.fauna(&sea, lucky);
                self.diver([15.5, 1.9, top + 2.6], [0.5, -0.8, 0.35], 0.0);
            }
            Zone::Twilight => {
                let red = [Dye(480.0, 70.0, 9.0), Dye(560.0, 42.0, 7.0)];
                let b1 = self.builder(&red, 0.04, 11);
                let b2 = self.builder(&[Dye(445.0, 60.0, 6.0), Dye(505.0, 35.0, 3.0)], 0.04, 12);
                let b3 = self.builder(&[Dye(530.0, 55.0, 6.0), Dye(580.0, 40.0, 3.0)], 0.05, 13);
                let f = [0.1, 0.9, 0.0];
                self.sow(reach, 1.25, 91, &patch(8.0, 101, -0.25, 0.3), &mut |s, x, y, q| {
                    let zt = s.s.floor.sand(x, y) + 9.0;
                    if let Some((p, n, k)) = s.ground(x, y, zt) {
                        if k == 0 && q.u() < 0.7 || !s.clear_of_eye(p, 1.8) {
                            return;
                        }
                        let i = (q.u() * 5.0) as u32;
                        let size = r(q, 0.35, 1.0).powi(2) * 2.4 + 0.25;
                        let h = [b1, b2, b3][(hash((x / 4.0) as i32, (y / 4.0) as i32, 2, 5) % 3) as usize];
                        let up = mix3([0.0, 0.0, 1.0], n, 0.55);
                        let v = q.u();
                        if v < 0.5 {
                            let m = s.shape(300 + h.stem as u32, i, p, size, &|e, q| {
                                fan(1.0, [0.2, 1.0, 0.0], h, e, q)
                            });
                            s.life.put(m, Place::new(p, up, 1.57 + 0.3 * q.n() as f32, size), i);
                        } else if v < 0.72 {
                            let m = s.shape(320 + h.stem as u32, i, p, size, &|e, q| {
                                let k = Basket {
                                    high: 1.0,
                                    wide: r(q, 0.14, 0.30),
                                    cords: 10 + (q.u() * 8.0) as usize,
                                    turns: r(q, 0.2, 0.8),
                                    rings: 10,
                                    cord: 0.010,
                                    belly: r(q, 0.4, 0.8),
                                    flare: r(q, -0.1, 0.5),
                                    lean: 0.12,
                                };
                                basket(&k, b2, e, q)
                            });
                            s.life.put(m, Place::new(p, [0.0, 0.0, 1.0], x, size), i);
                        } else if v < 0.86 {
                            let m = s.shape(340 + h.stem as u32, i, p, size, &|e, q| {
                                combs(1.0, 0.035, 0.42, 6, h, e, f, q)
                            });
                            let mut pl = Place::new(p, [0.0, 0.0, 1.0], 0.0, size);
                            pl.x = [1.0, 0.0, 0.0];
                            pl.y = [0.0, 1.0, 0.0];
                            s.life.put(m, pl, i);
                        } else {
                            let (a, b) = basis(n);
                            let _ = (a, b);
                            let m =
                                s.shape(360 + h.stem as u32, i, p, size * 0.6, &|e, q| shelves(1.0, h, e, q));
                            s.life.put(m, Place::along(p, [0.0, 0.0, 1.0], n, size * 0.6), i);
                        }
                    }
                });
                self.fauna(&sea, lucky);
                self.diver([6.5, 10.5, top + 1.6], [0.6, 0.8, -0.1], 1.5e-4);
            }
            Zone::Cave => {
                let red = [Dye(480.0, 60.0, 4.2), Dye(560.0, 40.0, 3.0)];
                let c = catchers(self.w, &self.s.for_life, z, 3);
                let b1 = self.builder(&red, 0.05, 21);
                let b2 = self.builder(&[Dye(440.0, 55.0, 2.0)], 0.04, 22);
                let b3 = self.builder(&c, 0.05, 23);
                let (p1, _) = self.plant(z, 7);
                let all = [b1, b2, b3];
                let mut q = Rand(self.w.seed as u64 + 5);
                let mut n0 = 0;
                for k in 0..7000 {
                    let x = r(&mut q, -2.0, 24.0);
                    let o = [
                        x,
                        2.6 * grad2(x / 13.0, 0.5, self.s.floor.p.seed ^ 33),
                        -self.s.floor.p.depth + r(&mut q, 1.0, 4.2),
                    ];
                    let d = way(&mut q);
                    let mut c = 0;
                    let Some((t, what, _)) = self.s.floor.march(o, d, 0.0, 14.0, 4e-3, &mut c) else {
                        continue;
                    };
                    let p = add(o, d, t);
                    let n = self.s.floor.normal(p, 0.12);
                    if !self.clear_of_eye(p, 1.5) || p[2] > -1.0 {
                        continue;
                    }
                    let thick = grad2(p[0] / 3.0 + p[2], p[1] / 3.0, 9);
                    if thick < -0.32 {
                        continue;
                    }
                    n0 += 1;
                    let i = (q.u() * 6.0) as u32;
                    let h = all[(hash(
                        (p[0] / 2.6).floor() as i32,
                        (p[1] / 2.6).floor() as i32,
                        (p[2] / 2.6).floor() as i32,
                        5,
                    ) % 3) as usize];
                    let lit = self.s.floor.free(add(p, n, 0.1), [0.0, 0.0, 1.0], 0.05, 14.0, 0.2);
                    let v = q.u();
                    if lit > 0.5 && v < 0.6 {
                        let size = r(&mut q, 0.15, 0.5);
                        let f = self.flow;
                        let m = self
                            .shape(400, i, p, size, &|e, q| tuft(1.0, 24, 0.08, mul(f, 0.3), p1.blade, e, q));
                        self.life.put(m, Place::new(p, mix3(n, [0.0, 0.0, 1.0], 0.5), k as f32, size), i);
                    } else if n[2] < -0.2 && v < 0.5 {
                        let size = r(&mut q, 0.4, 1.5);
                        let m = self.shape(410, i, p, size, &|e, q| roots(1.0, 0.008, [0.0; 3], b2, e, q));
                        self.life.put(m, Place::new(p, [0.0, 0.0, 1.0], k as f32, size), i);
                    } else if n[2].abs() < 0.75 && v < 0.72 {
                        let size = r(&mut q, 0.12, 0.55);
                        let m = self.shape(420 + h.stem as u32, i, p, size, &|e, q| shelves(1.0, h, e, q));
                        self.life.put(m, Place::along(p, [0.0, 0.0, 1.0], n, size), i);
                    } else if what == 1 {
                        let size = r(&mut q, 0.2, 0.9);
                        let m = self.shape(440 + h.stem as u32, i, p, size, &|e, q| {
                            fan(1.0, [1.0, 0.25, 0.0], h, e, q)
                        });
                        self.life.put(m, Place::new(p, mix3(n, [0.0, 0.0, 1.0], 0.2), k as f32, size), i);
                    }
                }
                let _ = n0;
                self.fauna(&sea, lucky);
                self.diver([12.0, 0.6, top + 0.9], [0.7, 0.4, 0.5], 0.0);
            }
            Zone::Brine => {
                let lake = -self.s.floor.p.depth - 1.0;
                let bone = self.builder(&[Dye(430.0, 70.0, 1.6), Dye(520.0, 50.0, 0.6)], 0.06, 31);
                let dark = self.builder(&[Dye(480.0, 110.0, 2.6)], 0.25, 32);
                let red = self.builder(&[Dye(480.0, 60.0, 5.0), Dye(560.0, 40.0, 3.6)], 0.05, 33);
                self.sow(24.0, 0.16, 111, &|_, _| 0.85, &mut |s, x, y, q| {
                    let h = s.s.floor.sand(x, y) - lake;
                    if !(-0.01..0.75).contains(&h) {
                        return;
                    }
                    let bed = smooth(0.62, 0.10, h + 0.35 * grad2(x / 1.6, y / 1.6, 3));
                    if (q.u() as f32) > bed {
                        return;
                    }
                    if let Some((p, n, _)) = s.ground(x, y, lake + 4.0) {
                        if !s.clear_of_eye(p, 1.0) {
                            return;
                        }
                        let i = (q.u() * 5.0) as u32;
                        let size = r(q, 0.07, 0.17);
                        let part = if q.u() < 0.75 { dark } else { bone };
                        let m = s.shape(500 + part.stem as u32, i, p, size, &|e, q| shell(part, e, q));
                        let t = [n[0] + 0.7 * q.n() as f32, n[1] + 0.7 * q.n() as f32, 1.0];
                        s.life.put(
                            m,
                            Place::new(add(p, n, 0.15 * size), t, r(q, 0.0, TAU), size),
                            i + (x * 97.0) as u32,
                        );
                    }
                });
                self.sow(26.0, 0.9, 112, &patch(5.0, 113, -0.1, 0.35), &mut |s, x, y, q| {
                    let h = s.s.floor.sand(x, y) - lake;
                    if !(0.18..1.6).contains(&h) {
                        return;
                    }
                    if let Some((p, _, _)) = s.ground(x, y, lake + 4.0) {
                        if !s.clear_of_eye(p, 1.3) {
                            return;
                        }
                        let i = (q.u() * 5.0) as u32;
                        let size = r(q, 0.35, 1.1);
                        let part = Parts { tip: red.stem, ..bone };
                        let m = s.shape(520, i, p, size, &|e, q| tubes(1.0, 26, part, e, q));
                        s.life.put(m, Place::new(p, [0.0, 0.0, 1.0], x, size), i);
                    }
                });
                self.fauna(&sea, lucky);
            }
            Zone::Vents => {
                let bone = self.builder(&[Dye(430.0, 70.0, 1.0)], 0.05, 41);
                let red = self.builder(&[Dye(480.0, 60.0, 5.0), Dye(555.0, 45.0, 4.2)], 0.05, 43);
                let mat = self.builder(&[Dye(430.0, 50.0, 0.8)], 0.03, 44);
                let part = Parts { tip: red.stem, ..bone };
                let vents = self.s.floor.vents.clone();
                let near = |x: f32, y: f32| {
                    vents.iter().map(|v| (x - v.at[0]).hypot(y - v.at[1]) - 2.0 * v.r).fold(99f32, f32::min)
                };
                self.sow(
                    reach,
                    0.75,
                    121,
                    &|x, y| {
                        let d = near(x, y);
                        smooth(
                            3.0,
                            0.4,
                            d + 3.4 * grad2(x / 4.5, y / 4.5, 7) + 1.2 * grad2(x / 1.3, y / 1.3, 9),
                        )
                    },
                    &mut |s, x, y, q| {
                        if let Some((p, n, _)) = s.ground(x, y, s.s.at[2] + 9.0) {
                            if !s.clear_of_eye(p, 1.6) || p[2] > s.s.floor.sand(x, y) + 1.5 {
                                return;
                            }
                            let i = (q.u() * 6.0) as u32;
                            let size = r(q, 0.35, 1.5);
                            let m = s.shape(600, i, p, size, &|e, q| tubes(1.0, 34, part, e, q));
                            s.life.put(m, Place::new(p, mix3(n, [0.0, 0.0, 1.0], 0.4), x, size), i);
                        }
                    },
                );
                self.sow(
                    reach,
                    0.30,
                    122,
                    &|x, y| {
                        let d = near(x, y);
                        0.8 * smooth(4.5, 1.0, d + 2.5 * grad2(x / 2.0, y / 2.0, 8))
                    },
                    &mut |s, x, y, q| {
                        if let Some((p, n, _)) = s.ground(x, y, s.s.at[2] + 9.0) {
                            if !s.clear_of_eye(p, 1.2) || p[2] > s.s.floor.sand(x, y) + 1.8 {
                                return;
                            }
                            let i = (q.u() * 5.0) as u32;
                            let size = r(q, 0.08, 0.24);
                            let m = s.shape(620, i, p, size, &|e, q| shell(mat, e, q));
                            s.life.put(
                                m,
                                Place::new(
                                    p,
                                    add(n, [0.5 * q.n() as f32, 0.5 * q.n() as f32, 0.0], 1.0),
                                    x * 31.0,
                                    size,
                                ),
                                i,
                            );
                        }
                    },
                );
                self.fauna(&sea, lucky);
                self.diver([15.0, 1.4, top + 2.4], [0.7, -0.7, 0.0], 0.0);
            }
            Zone::Open => {
                self.great(&sea);
                self.fauna(&sea, lucky);
                self.diver([17.0, 3.8, top + 2.8], [0.8, -0.3, 0.35], 0.0);
                self.diver([18.6, 5.3, top + 2.1], [0.9, -0.2, 0.3], 0.0);
            }
            Zone::Dark => {
                self.meadow(reach);
                self.fauna(&sea, lucky);
                self.diver([19.0, 3.0, top + 0.9], [0.4, -1.0, -0.15], 1.2e-8);
            }
            Zone::Ice => {
                let c = catchers(self.w, &self.s.for_life, 6.0, 3);
                let (p1, _) = self.plant(6.0, 5);
                let pale = self.builder(&[Dye(430.0, 60.0, 0.8)], 0.04, 61);
                let rose = self.builder(&[Dye(500.0, 60.0, 2.2), Dye(555.0, 40.0, 1.6)], 0.05, 62);
                let hang = Parts { stem: p1.blade, blade: p1.bulb, ..p1 };
                let _ = c;
                let from = top - 2.0;
                let f = self.flow;
                let _ = (hang, f, from);
                self.ceiling(reach, p1, pale, rose);
                self.fauna(&sea, lucky);
                self.diver([11.0, 1.2, top + 1.0], [0.6, -0.8, 0.2], 0.0);
            }
            Zone::Climb => {
                let d = self.daily();
                self.sunk = d.above(self.hour);
                self.layer = Some(d.layer(self.hour));
                self.fauna(&sea, lucky);
            }
            Zone::Skin => {
                let h = self.blues(z.max(1.0));
                let mut a = sea.clone();
                a.depth = 2.0;
                self.floaters(&a, reach, &h);
                let mark = self.mark;
                self.mark[2] = -2.2;
                self.fauna(&a, 3);
                self.mark = mark;
            }
            Zone::Study(k) => {
                let c = catchers(self.w, &self.s.for_life, z, 3);
                let plum = [Dye(550.0, 50.0, 2.6), Dye(490.0, 30.0, 0.8)];
                let gold = [Dye(440.0, 55.0, 2.6), Dye(500.0, 40.0, 1.2)];
                let row = |i: usize, n: usize, wide: f32, far: f32| {
                    ((i % n) as f32 - 0.5 * (n as f32 - 1.0)) * wide + far * 0.0
                };
                let floor = -self.s.floor.p.depth;
                match k {
                    0 | 1 => {
                        let n = if k == 0 { 12 } else { 48 };
                        let cols = if k == 0 { 4 } else { 8 };
                        let l = tries(&sea, 48);
                        let from = if k == 0 { self.first } else { 0 };
                        for (i, p) in l.iter().skip(from).take(n).enumerate() {
                            let rows = n / cols;
                            let d = 5.0;
                            let hh = self.s.cam.tan * d;
                            let ww = hh * self.s.cam.w as f32 / self.s.cam.h as f32;
                            let x = ((i % cols) as f32 + 0.5) / cols as f32 * 2.0 - 1.0;
                            let y = 1.0 - ((i / cols) as f32 + 0.5) / rows as f32 * 2.0;
                            let at = [self.mark[0] + d, self.mark[1] - x * ww, self.mark[2] + y * hh];
                            let mut p = p.clone();
                            let size = if p.bell > 0.0 && p.chain < 2 { 0.62 } else { 1.0 };
                            p.len = 1.55 * ww / cols as f32 * size;
                            let h = self.skins(&p);
                            let ph = self.gone * 0.35 + i as f32 * 0.17;
                            self.animal(
                                &p,
                                h,
                                at,
                                unit([-0.42, 1.0, 0.0]),
                                [-0.25, 0.0, 1.0],
                                ph,
                                0.0,
                                1.0,
                                i as u32 * 77 + 5,
                                true,
                                24,
                            );
                        }
                    }
                    2 => {
                        let h = [
                            self.beast(&c, 0.05, 0.03, 0.10, Marks::Spots),
                            self.beast(&plum, 0.05, 0.03, 0.12, Marks::Mottle),
                            self.beast(&gold, 0.05, 0.04, 0.2, Marks::Bands),
                        ];
                        for i in 0..9 {
                            let (x, y) =
                                (2.6 + 1.0 * (i / 3) as f32, -row(i, 3, 1.05 + 0.25 * (i / 3) as f32, 0.0));
                            if let Some((p, n, _)) = self.ground(x, y, top) {
                                let w = walker_of(60 + i as u32, 1.0);
                                let part = h[i % 3];
                                let e = self.e(p) / 0.55;
                                let mut q = Rand(i as u64);
                                let m = self.life.shape(walker(&w, self.t, part, e, &mut q));
                                self.life.put(
                                    m,
                                    Place::along(p, [-0.6, 0.8 - 0.2 * i as f32, 0.0], n, 0.55),
                                    i as u32,
                                );
                            }
                        }
                    }
                    _ => {
                        let (p1, _) = self.plant(z, 1);
                        let b2 = self.builder(&gold, 0.05, 2);
                        let place = [
                            (0u32, 0u32),
                            (1, 0),
                            (2, 0),
                            (3, 0),
                            (4, 0),
                            (0, 1),
                            (1, 1),
                            (2, 1),
                            (3, 1),
                            (4, 1),
                        ];
                        self.show_reefs(
                            &sea,
                            &place.map(|(k, v)| {
                                let i = k as usize;
                                let r = v as f32;
                                (
                                    [4.2 + 2.0 * r, -row(i, 5, 1.12 + 0.50 * r, 0.0), -9.0],
                                    k,
                                    v,
                                    0.62 + 0.24 * r,
                                )
                            }),
                            &[c.clone(), gold.to_vec(), plum.to_vec()],
                            p1,
                            b2,
                        );
                    }
                }
            }
            Zone::Soda => {
                let c = catchers(self.w, &self.s.for_life, z, 3);
                let (p1, _) = self.plant(z, 5);
                let b1 = self.builder(&c, 0.05, 71);
                let b2 = self.builder(&[Dye(440.0, 55.0, 2.4), Dye(500.0, 40.0, 0.8)], 0.05, 72);
                self.sow(reach, 0.8, 151, &patch(6.0, 153, -0.1, 0.35), &mut |s, x, y, q| {
                    if let Some((p, n, _)) = s.ground(x, y, -1.5) {
                        if !s.clear_of_eye(p, 1.4) {
                            return;
                        }
                        let i = (q.u() * 6.0) as u32;
                        let v = q.u();
                        if v < 0.6 {
                            let size = r(q, 0.12, 0.45);
                            let f = s.flow;
                            let m = s.shape(680, i, p, size, &|e, q| {
                                tuft(1.0, 30, 0.035, mul(f, 0.6), p1.blade, e, q)
                            });
                            s.life.put(m, Place::new(p, mix3(n, [0.0, 0.0, 1.0], 0.5), 0.0, size), i);
                        } else {
                            let h = if v < 0.8 { b1 } else { b2 };
                            let size = r(q, 0.25, 0.9);
                            let m = s.shape(690 + h.stem as u32, i, p, size, &|e, q| dome(1.0, 0.7, h, e, q));
                            s.life.put(
                                m,
                                Place::new(add(p, n, -0.06 * size), mix3(n, [0.0, 0.0, 1.0], 0.5), x, size),
                                i,
                            );
                        }
                    }
                });
                self.fauna(&sea, lucky);
                self.diver([14.5, 2.0, top + 0.8], [0.6, 0.8, 0.1], 0.0);
            }
        }
    }
}
