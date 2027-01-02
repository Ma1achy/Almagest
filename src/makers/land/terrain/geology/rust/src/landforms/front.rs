use super::{diffusion::Spread, back, d3, ddot, f3, rel, Cell, Grid, Plate};
use terrain_noise::hash;

pub(super) struct Front {
    edges: Vec<u64>,
    near: Vec<u64>,
    next: Vec<u64>,
    dirty: Vec<bool>,
    changed: Vec<usize>,
    pub claims: Vec<u32>,
    holes: Vec<usize>,
    pending: Vec<(usize, u32)>,
}

impl Front {
    pub fn new(cells: usize) -> Self {
        Self {
            edges: vec![0; cells],
            near: vec![0; cells],
            next: vec![0; cells],
            dirty: vec![true; cells],
            changed: (0..cells).collect(),
            claims: vec![u32::MAX; cells],
            holes: Vec::with_capacity(cells),
            pending: Vec::with_capacity(cells),
        }
    }

    pub fn changed(&mut self, grid: &Grid, i: usize) {
        for k in std::iter::once(i).chain(grid.nb[i].map(|j| j as usize)) {
            if !self.dirty[k] {
                self.dirty[k] = true;
                self.changed.push(k);
            }
        }
    }

    pub fn refresh(&mut self, grid: &Grid, owner: &[u16]) {
        for i in self.changed.drain(..) {
            self.dirty[i] = false;
            self.edges[i] = grid.nb[i]
                .iter()
                .fold(1 << owner[i], |bits, &j| bits | (1 << owner[j as usize]));
        }
    }

    pub fn boundary(&self, i: usize) -> bool {
        !self.edges[i].is_power_of_two()
    }

    pub fn expand(&mut self, spread: &Spread, steps: usize) {
        self.near.copy_from_slice(&self.edges);
        for _ in 1..steps {
            spread.reach(&self.near, &mut self.next);
            std::mem::swap(&mut self.near, &mut self.next);
        }
    }

    pub fn claim(&mut self, grid: &Grid, plates: &[Plate], owner: &[u16]) {
        self.holes.clear();
        for (i, out) in self.claims.iter_mut().enumerate() {
            let d = d3(grid.dir[i]);
            let mut left = self.near[i];
            let mut best = -1.0;
            *out = u32::MAX;
            while left != 0 {
                let p = left.trailing_zeros() as usize;
                left &= left - 1;
                let plate = &plates[p];
                let k = grid.cell(f3(back(&plate.r, d)));
                let thick = plate.top[k];
                if thick < 0.0 {
                    continue;
                }
                let packed = (p as u32) << 24 | k as u32;
                if left == 0 && *out == u32::MAX {
                    *out = packed;
                    break;
                }
                let stay = if owner[i] as usize == p { 1.0 } else { 0.0 };
                let rank = if thick > 12.0 {
                    1000.0 + stay * 200.0 + thick
                } else {
                    300.0
                        + 4.0 * ((p * 7 + 3) % plates.len()) as f32
                        + stay * 0.5
                        + if thick > 6.0 { 3.0 } else { 0.0 }
                };
                if rank > best {
                    best = rank;
                    *out = packed;
                }
            }
            if *out == u32::MAX {
                self.holes.push(i);
            }
        }
    }

    pub fn fill(&mut self, g: &Grid, plates: &mut [Plate], st: usize, now: f32, dt: f32, km: f64) {
        for _ in 0..200 {
            if self.holes.is_empty() {
                break;
            }
            let mut remain = 0;
            for index in 0..self.holes.len() {
                let i = self.holes[index];
                let d = d3(g.dir[i]);
                let mut own = [(u16::MAX, 0u32, 0u32); 4];
                let mut m = 0;
                for q_ in 0..4 {
                    let j = g.nb[i][q_] as usize;
                    if self.claims[j] == u32::MAX {
                        continue;
                    }
                    let p = (self.claims[j] >> 24) as u16;
                    match own[..m].iter().position(|x| x.0 == p) {
                        Some(k) => own[k].1 += 1,
                        None => {
                            own[m] = (p, 1, self.claims[j] & 0xffffff);
                            m += 1
                        }
                    }
                }
                let Some(k) = (0..m).max_by_key(|&k| {
                    own[k].1 * 8 + (hash(i as i32, st as i32, own[k].0 as i32, 3) & 7)
                }) else {
                    self.holes[remain] = i;
                    remain += 1;
                    continue;
                };
                let p = own[k].0 as usize;
                let mate = (0..m)
                    .find(|&z| z != k)
                    .map(|z| own[z].0)
                    .unwrap_or(p as u16);
                let parting = mate as usize != p && {
                    let v = rel(&plates[p], &plates[mate as usize], d, km);
                    ddot(v, v).sqrt() > 4.0
                };
                let like = plates[p].c[own[k].2 as usize];
                let c = if parting {
                    Cell {
                        on: true,
                        thick: 0.0,
                        born: now - dt * 0.5,
                        mate,
                        built: -1500.0,
                        strain: 0.0,
                        torn: -1500.0,
                        arc: 0.0,
                    }
                } else {
                    like
                };
                let at = g.cell(f3(back(&plates[p].r, d)));
                if !plates[p].c[at].on {
                    plates[p].on.push(at as u32)
                }
                plates[p].c[at] = c;
                plates[p].top[at] = c.thick;
                self.pending.push((i, (p as u32) << 24 | at as u32));
            }
            self.holes.truncate(remain);
            for (i, claim) in self.pending.drain(..) {
                self.claims[i] = claim;
            }
        }
    }
}

#[test]
fn charter_front_only_rechecks_changes_and_their_neighbours() {
    let grid = Grid::new(8);
    let mut front = Front::new(grid.c);
    let mut owner = vec![0; grid.c];
    front.refresh(&grid, &owner);
    owner[0] = 1;
    front.changed(&grid, 0);
    front.changed(&grid, 0);
    assert_eq!(front.changed.len(), 5);
    front.refresh(&grid, &owner);
    assert!(front.changed.is_empty());
    front.expand(&Spread::new(&grid), 2);
    for i in 0..grid.c {
        let touches = |k: usize| k == 0 || grid.nb[k].contains(&0);
        assert_eq!(front.boundary(i), touches(i));
        let reaches = touches(i) || grid.nb[i].iter().any(|&j| touches(j as usize));
        assert_eq!(front.near[i], if reaches { 3 } else { 1 });
    }
}
