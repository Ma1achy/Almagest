use crate::math::*;
#[derive(Clone, Copy, Debug)]
pub struct Spot<'a> {
    pub t: f32,
    pub sun: f32,
    pub wind: f32,
    pub hour: f32,
    pub high: f32,
    pub flowers: &'a [(&'a str, f32)],
    pub water: f32,
    pub shore: f32,
    pub litter: f32,
    pub damp: f32,
    pub grass: f32,
    pub wood: f32,
    pub lime: f32,
    pub oxygen: f32,
    pub air: f32,
    pub g: f32,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Food {
    Flowers(&'static [&'static str]),
    Litter,
    Grass,
    Prey,
    Water,
    Shore,
    Any,
}
#[derive(Clone, Copy, Debug)]
pub struct Kind {
    pub name: &'static str,
    pub record: &'static str,
    pub mass: f32,
    pub food: Food,
    pub cold: f32,
    pub best: f32,
    pub bask: f32,
    pub wind: f32,
    pub day: f32,
    pub many: f32,
    pub from: &'static str,
    pub flies: bool,
}
pub const KINDS: &[Kind] = &[
    Kind {
        name: "bumblebee",
        record: "bumblebee",
        mass: 200.0,
        food: Food::Flowers(&["knapweed", "clover", "thistle", "scabious", "lavender", "dog-rose"]),
        cold: 6.0,
        best: 19.0,
        bask: 1.0,
        wind: 9.0,
        day: 1.0,
        many: 600.0,
        from: "walks of 100 m by 4 m: a few to some tens a walk where flowers are many, so 100 to 1000 a hectare (PRIOR)",
        flies: true,
    },
    Kind {
        name: "peacock",
        record: "peacock",
        mass: 250.0,
        food: Food::Flowers(&["thistle", "knapweed", "scabious", "clover"]),
        cold: 13.0,
        best: 23.0,
        bask: 6.0,
        wind: 5.5,
        day: 1.0,
        many: 40.0,
        from: "counts fall off under 19 C without sun (SEARCH); numbers PRIOR",
        flies: true,
    },
    Kind {
        name: "brimstone",
        record: "brimstone",
        mass: 200.0,
        food: Food::Flowers(&["thistle", "knapweed", "scabious", "primrose"]),
        cold: 12.0,
        best: 21.0,
        bask: 6.0,
        wind: 5.5,
        day: 1.0,
        many: 20.0,
        from: "PRIOR",
        flies: true,
    },
    Kind {
        name: "rose chafer",
        record: "rose-chafer",
        mass: 650.0,
        food: Food::Flowers(&["dog-rose", "thistle", "yarrow"]),
        cold: 16.0,
        best: 25.0,
        bask: 4.0,
        wind: 7.0,
        day: 1.0,
        many: 4.0,
        from: "PRIOR",
        flies: true,
    },
    Kind {
        name: "darter",
        record: "dragonfly",
        mass: 330.0,
        food: Food::Prey,
        cold: 14.0,
        best: 23.0,
        bask: 6.0,
        wind: 6.0,
        day: 1.0,
        many: 20.0,
        from: "PRIOR",
        flies: true,
    },
    Kind {
        name: "garden spider",
        record: "spider",
        mass: 400.0,
        food: Food::Prey,
        cold: 5.0,
        best: 17.0,
        bask: 0.0,
        wind: 8.0,
        day: -1.0,
        many: 700.0,
        from: "PRIOR",
        flies: false,
    },
    Kind {
        name: "ant",
        record: "ant",
        mass: 1.0,
        food: Food::Any,
        cold: 9.0,
        best: 24.0,
        bask: 3.0,
        wind: 20.0,
        day: -1.0,
        many: 300000.0,
        from: "nests of 4 to 7 thousand, a tenth outside (PRIOR)",
        flies: false,
    },
    Kind {
        name: "grasshopper",
        record: "grasshopper",
        mass: 250.0,
        food: Food::Grass,
        cold: 12.0,
        best: 26.0,
        bask: 6.0,
        wind: 12.0,
        day: 1.0,
        many: 8000.0,
        from: "about one a square metre in dry grass (PRIOR)",
        flies: false,
    },
    Kind {
        name: "millipede",
        record: "millipede",
        mass: 250.0,
        food: Food::Litter,
        cold: 4.0,
        best: 14.0,
        bask: 0.0,
        wind: 99.0,
        day: 0.0,
        many: 200000.0,
        from: "some to tens a square metre in lime wood (PRIOR)",
        flies: false,
    },
    Kind {
        name: "snail",
        record: "snail",
        mass: 2500.0,
        food: Food::Any,
        cold: 4.0,
        best: 15.0,
        bask: 0.0,
        wind: 99.0,
        day: 0.0,
        many: 10000.0,
        from: "about one a square metre (PRIOR)",
        flies: false,
    },
    Kind {
        name: "shore crab",
        record: "crab",
        mass: 40000.0,
        food: Food::Shore,
        cold: 4.0,
        best: 14.0,
        bask: 0.0,
        wind: 99.0,
        day: -1.0,
        many: 5000.0,
        from: "PRIOR",
        flies: false,
    },
    Kind {
        name: "yellow underwing",
        record: "moth",
        mass: 300.0,
        food: Food::Flowers(&["clover", "knapweed", "daisy"]),
        cold: 8.0,
        best: 17.0,
        bask: 0.0,
        wind: 6.0,
        day: 0.0,
        many: 60.0,
        from: "PRIOR",
        flies: true,
    },
    Kind {
        name: "midge",
        record: "midge",
        mass: 1.0,
        food: Food::Water,
        cold: 7.0,
        best: 17.0,
        bask: 0.0,
        wind: 2.5,
        day: 0.5,
        many: 200000.0,
        from: "swarms keep one density and stand over a mark (Kelley and Ouellette 2013, SEARCH); numbers PRIOR",
        flies: true,
    },
    Kind {
        name: "mayfly",
        record: "mayfly",
        mass: 20.0,
        food: Food::Water,
        cold: 11.0,
        best: 19.0,
        bask: 0.0,
        wind: 3.0,
        day: 0.5,
        many: 3000.0,
        from: "PRIOR",
        flies: true,
    },
];
impl Spot<'_> {
    pub fn mild() -> Spot<'static> {
        Spot {
            t: 21.0,
            sun: 0.9,
            wind: 1.5,
            hour: 13.0,
            high: 50.0,
            flowers: &[("knapweed", 6.0), ("clover", 10.0), ("daisy", 6.0)],
            water: 400.0,
            shore: 1e6,
            litter: 0.05,
            damp: 0.4,
            grass: 0.35,
            wood: 0.05,
            lime: 0.6,
            oxygen: 21.0,
            air: 1.0,
            g: 1.0,
        }
    }
}
fn hour(day: f32, high: f32) -> f32 {
    if day < 0.0 {
        1.0
    } else if day >= 1.0 {
        smooth(3.0, 14.0, high)
    } else if day <= 0.0 {
        smooth(2.0, -6.0, high)
    } else {
        (-((high - 1.0) / 6.0).powi(2)).exp()
    }
}
impl Kind {
    pub fn fed(&self, s: &Spot) -> f32 {
        let full = |x: f32, half: f32| x / (x + half);
        match self.food {
            Food::Flowers(l) => {
                let n: f32 = s
                    .flowers
                    .iter()
                    .map(|(k, n)| l.iter().position(|q| q == k).map_or(0.0, |i| n / (1.0 + 0.6 * i as f32)))
                    .sum();
                1.35 * full(n, 4.0)
            }
            Food::Litter => full(s.litter, 0.3) * smooth(0.25, 0.6, s.damp) * (0.3 + 0.7 * s.lime),
            Food::Grass => smooth(0.05, 0.2, s.grass) * smooth(1.2, 0.5, s.grass) * smooth(0.85, 0.5, s.damp),
            Food::Prey => full(s.grass + 4.0 * s.wood, 0.3) * (0.35 + 0.65 * (-s.water / 150.0).exp()),
            Food::Water => (-s.water / 60.0).exp(),
            Food::Shore => smooth(8.0, 1.0, s.shore),
            Food::Any => 0.4 + 0.6 * s.lime * smooth(0.2, 0.5, s.damp),
        }
    }

    pub fn density(&self, s: &Spot) -> f32 {
        let body = s.t + self.bask * s.sun;
        let warm = smooth(self.cold - 2.0, self.best, body) * smooth(46.0, 36.0, body);
        let blow = 1.0 / (1.0 + (s.wind / self.wind).powi(4));
        let breath = smooth(6.0, 14.0, s.oxygen);
        let lift = if self.flies { sat((s.air / s.g).sqrt()) } else { 1.0 };
        let fed = self.fed(s).min(1.0);
        if fed < 0.01 {
            return 0.0;
        }
        self.many / 1e4 * warm * blow * breath * lift * fed * hour(self.day, s.high)
    }
    pub fn host<'a>(&self, s: &Spot<'a>, u: f32) -> Option<&'a str> {
        let Food::Flowers(l) = self.food else { return None };
        let w: Vec<f32> =
            s.flowers.iter().map(|(k, n)| l.iter().position(|q| q == k).map_or(0.0, |i| n / (1.0 + 0.6 * i as f32))).collect();
        let sum: f32 = w.iter().sum();
        if sum <= 0.0 {
            return None;
        }
        let mut x = u * sum;
        for (i, a) in w.iter().enumerate() {
            x -= a;
            if x <= 0.0 {
                return Some(s.flowers[i].0);
            }
        }
        None
    }
}

#[derive(Clone, Copy, Debug)]
pub struct One {
    pub kind: usize,
    pub x: f32,
    pub y: f32,
    pub seed: u64,
}
pub fn cell(seed: u64, i: i32, j: i32, s: &Spot) -> Vec<One> {
    let mut o = vec![];
    for (k, q) in KINDS.iter().enumerate() {
        let mut r = Rng::new(seed ^ (i as u32 as u64) << 32 | j as u32 as u64, 700 + k as u64);
        let n = q.density(s);
        let mut p = (-n.min(40.0)).exp();
        let u = r.u();
        let (mut c, mut m) = (p, 0);
        while u > c && m < 200 {
            m += 1;
            p *= n / m as f32;
            c += p;
        }
        for _ in 0..m {
            o.push(One { kind: k, x: i as f32 + r.u(), y: j as f32 + r.u(), seed: (r.u() * 1e7) as u64 });
        }
    }
    o
}
/// Largest body that this air and pull allow, as a factor on the length of Earth's largest of the plan. Air tubes: the share of a leg's root filled by them grows with size (Kaiser 2007, SEARCH), so length goes with oxygen; legs: load on a tube's cross-section goes with length x pull. OURS: both taken linear, the lower one rules. A soft new shell sags sooner than a hard one breaks, so the pull counts with power .8.
pub fn largest(oxygen: f32, g: f32) -> f32 {
    (oxygen / 21.0).min(g.powf(-0.8))
}
pub fn leg_for(g: f32) -> f32 {
    g.powf(-0.5).min(3.0)
}
