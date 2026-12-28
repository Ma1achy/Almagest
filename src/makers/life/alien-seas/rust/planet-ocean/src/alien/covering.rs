use super::*;

impl<'a> Make<'a> {
    pub fn flesh(&self, d: &[Dye], base: f32, film: f32) -> (S, S) {
        flesh(&self.b, d, base, film)
    }
    pub fn glow(&self, rate: f32, peak: f32) -> S {
        photons(&self.b, rate, peak, 62.0, self.flux)
    }
    pub fn spark(&mut self, p: V3, i: S, r: f32) {
        if i.iter().sum::<f32>() > 0.0 {
            self.life.embers.push(Ember { p, i, r, seen: true });
        }
    }
    pub fn plant(&mut self, z: f32, seed: u32) -> (Parts, S) {
        let c = catchers(self.w, &self.s.for_life, z, seed);
        let leaf = self.flesh(&c, 0.10, 0.36);
        let mut old = c.clone();
        for d in old.iter_mut() {
            d.2 *= 0.45;
        }
        old.push(Dye(420.0, 90.0, 0.8));
        let worn = self.flesh(&old, 0.22, 0.5);
        let stem =
            self.flesh(&c.iter().map(|d| Dye(d.0, d.1 * 1.2, d.2 * 0.7)).collect::<Vec<_>>(), 0.45, 0.6);
        let bulb = self.flesh(&c.iter().map(|d| Dye(d.0, d.1, d.2 * 0.32)).collect::<Vec<_>>(), 0.10, 0.4);
        let h = Parts {
            blade: self.life.hide(Hide {
                marks: Marks::Mottle,
                size: 0.10,
                much: 0.28,
                shine: 0.030,
                width: 0.30,
                grain: 0.012,
                deep: 0.12,
                ..Hide::new(leaf, worn)
            }),
            stem: self.life.hide(Hide {
                size: 0.12,
                much: 0.35,
                grain: 0.006,
                deep: 0.3,
                ..Hide::new(stem, worn)
            }),
            bulb: self.life.hide(Hide {
                size: 0.03,
                much: 0.25,
                shine: 0.045,
                width: 0.20,
                ..Hide::new(bulb, leaf)
            }),
            tip: self.life.hide(Hide { size: 0.01, much: 0.3, ..Hide::new(bulb, leaf) }),
        };
        (h, leaf.0)
    }
    pub fn builder(&mut self, skin: &[Dye], pale: f32, seed: u32) -> Parts {
        let f = frac(hash(seed as i32, 8, 2, self.w.seed));
        let bone = self.flesh(&[Dye(410.0, 90.0, 0.5 + 0.5 * f)], pale + 0.22, 0.5);
        let coat = self.flesh(skin, 0.30, 0.45);
        let cups = [0.011, 0.02, 0.034][(f * 2.99) as usize];
        let film = self.flesh(&skin.iter().map(|d| Dye(d.0, d.1, d.2 * 0.4)).collect::<Vec<_>>(), 0.14, 0.5);
        Parts {
            stem: self.life.hide(Hide {
                size: 0.05 + 0.06 * f,
                much: 0.30,
                grain: 0.005,
                deep: 0.30,
                dust: 0.35,
                cups,
                ..Hide::new(coat, bone)
            }),
            blade: self.life.hide(Hide {
                size: 0.03,
                much: 0.4,
                grain: 0.003,
                deep: 0.25,
                ..Hide::new(film, bone)
            }),
            bulb: self.life.hide(Hide { size: 0.02, much: 0.4, ..Hide::new(coat, film) }),
            tip: self.life.hide(Hide { size: 0.01, much: 0.5, ..Hide::new(film, bone) }),
        }
    }
    pub fn jelly(&mut self, tint: &[Dye], organ: &[Dye], glow: S) -> Parts {
        let j = self.flesh(tint, 0.05, 0.12);
        let veil = self.flesh(tint, 0.04, 0.2);
        let o = self.flesh(organ, 0.15, 0.4);
        Parts {
            stem: self.life.hide(Hide {
                clear: 0.055,
                shine: 0.022,
                width: 0.14,
                marks: Marks::Mottle,
                size: 0.05,
                much: 0.2,
                grain: 0.02,
                deep: 0.05,
                glow,
                ..Hide::new(j, veil)
            }),
            blade: self.life.hide(Hide {
                clear: 0.16,
                size: 0.02,
                much: 0.3,
                grain: 0.01,
                deep: 0.1,
                shine: 0.01,
                glow: sk(glow, 0.5),
                ..Hide::new(veil, j)
            }),
            bulb: self.life.hide(Hide { size: 0.012, much: 0.4, shine: 0.03, ..Hide::new(o, j) }),
            tip: self.life.hide(Hide { clear: 0.30, size: 0.02, much: 0.3, glow, ..Hide::new(veil, o) }),
        }
    }
    pub(super) fn beast(&mut self, back: &[Dye], belly: f32, shine: f32, size: f32, marks: Marks) -> Parts {
        let a = self.flesh(back, 0.40, 0.4);
        let b = self.flesh(&back.iter().map(|d| Dye(d.0, d.1, d.2 * 0.3)).collect::<Vec<_>>(), belly, 0.4);
        let fin = self.flesh(&back.iter().map(|d| Dye(d.0, d.1, d.2 * 0.5)).collect::<Vec<_>>(), 0.12, 0.35);
        let eye = self.flesh(&[Dye(550.0, 300.0, 14.0)], 6.0, 1.0);
        Parts {
            stem: self.life.hide(Hide {
                marks,
                size,
                much: 0.42,
                shine,
                width: 0.30,
                grain: 0.003,
                deep: 0.10,
                ..Hide::new(a, b)
            }),
            blade: self.life.hide(Hide {
                marks: Marks::Bands,
                size: 0.028,
                much: 0.5,
                shine: 0.02,
                width: 0.3,
                clear: 0.0,
                grain: 0.004,
                deep: 0.1,
                ..Hide::new(fin, b)
            }),
            bulb: self.life.hide(Hide::new(b, a)),
            tip: self.life.hide(Hide { shine: 0.05, width: 0.08, deep: 0.0, ..Hide::new(eye, eye) }),
        }
    }
    pub(super) fn diver(&mut self, p: V3, dir: V3, lamp: f32) {
        if !self.divers {
            return;
        }
        let suit = self.flesh(&[Dye(550.0, 300.0, 3.0)], 1.2, 1.0);
        let tank = self.flesh(&[Dye(420.0, 60.0, 0.6)], 0.25, 1.0);
        let glass = self.flesh(&[], 0.4, 1.0);
        let h = Parts {
            stem: self.life.hide(Hide { grain: 0.02, deep: 0.08, much: 0.1, ..Hide::new(suit, suit) }),
            blade: self.life.hide(Hide::new(suit, suit)),
            bulb: self.life.hide(Hide { shine: 0.05, width: 0.2, ..Hide::new(tank, tank) }),
            tip: self.life.hide(Hide { shine: 0.05, width: 0.1, ..Hide::new(glass, glass) }),
        };
        let e = self.e(p);
        let m = self.life.shape(diver(h, e));
        let pl = Place::along(p, dir, [0.0, 0.0, 1.0], 1.0);
        self.life.put(m, pl, 5).tone = 1.0;
        if lamp > 0.0 {
            let i = each(|i| lamp * (0.6 + 0.6 * i as f32 / 7.0));
            self.life.embers.push(Ember { p: pl.out([0.62, 0.22, -0.30]), i, r: 0.02, seen: true });
        }
    }
    pub(super) fn blues(&mut self, z: f32) -> Vec<Parts> {
        let c = catchers(self.w, &self.s.for_life, z, 9);
        (0..3)
            .map(|k| {
                let f = frac(hash(k, 5, 5, self.w.seed));
                let own = [Dye(610.0, 60.0, 2.6 + 2.0 * f), Dye(540.0, 45.0, 0.9)];
                let float = self.flesh(&own, 0.05, 0.3);
                let sail = if k == 1 {
                    self.flesh(&c, 0.10, 0.22)
                } else {
                    self.flesh(&[Dye(520.0 - 60.0 * f, 50.0, 1.4 + 1.5 * f)], 0.05, 0.25)
                };
                let dark = self.flesh(&[Dye(590.0, 90.0, 5.0), Dye(500.0, 60.0, 2.0)], 0.3, 0.3);
                Parts {
                    stem: self.life.hide(Hide {
                        shine: 0.05,
                        width: 0.10,
                        size: 0.05,
                        much: 0.3,
                        grain: 0.02,
                        deep: 0.05,
                        soft: 0.6,
                        ..Hide::new(float, sail)
                    }),
                    blade: self.life.hide(Hide {
                        marks: Marks::Bands,
                        size: 0.05,
                        much: 0.45,
                        shine: 0.04,
                        width: 0.14,
                        grain: 0.03,
                        deep: 0.05,
                        soft: 0.5,
                        ..Hide::new(sail, float)
                    }),
                    bulb: self.life.hide(Hide { shine: 0.03, ..Hide::new(dark, float) }),
                    tip: self.life.hide(Hide { shine: 0.03, width: 0.2, ..Hide::new(dark, float) }),
                }
            })
            .collect()
    }
}
