//! Heat, wind, sea currents and water through one year, on the coarse grid. Months are twelfths of the orbit.
//! Every step solves balances that hold exactly from cell to cell; the water of the whole planet is counted at the end (`Budget`).
//! Laws and their sources stand beside the numbers. FIT: chosen so that Earth's own heights give Earth's own climate (see `check`).
use crate::{grid::*, m::*, record::*};
pub const M: usize = 12;
type F = Vec<f32>;
#[derive(Default, Clone, Debug)] pub struct Budget { pub sea_evap: f64, pub sea_rain: f64, pub land_evap: f64, pub land_rain: f64, pub runoff: f64, pub ice_growth: f64, pub ground_change: f64, pub air_change: f64, pub clipped: f64 }
pub struct Climate {
    pub r: Rec, pub g: Grid, /** ground above the sea, m (0 at sea); sea depth, m; share of sea in the cell */ pub h: F, pub depth: F, pub sea: F,
    /** by month: temperature of the ground, K; rain and snow together, evaporation, possible evaporation, kg/m2/s; vapour column, kg/m2; snow on the ground, kg/m2; soil water 0..1; cloud share; column humidity 0..1 */
    pub t: Vec<F>, pub rain: Vec<F>, pub evap: Vec<F>, pub pet: Vec<F>, pub vap: Vec<F>, pub snow: Vec<F>, pub soil: Vec<F>, pub cloud: Vec<F>, pub hum: Vec<F>, pub wind: Vec<Vec<V>>, pub gust: Vec<F>, /** share of the month's water that falls as snow */ pub flake: Vec<F>, pub run: Vec<F>,
    pub cur: Vec<V>, /** ice gained a year, kg/m2 */ pub ice: F, /** water rising from below, m/s */ pub rise: F, pub bud: Budget, pub upslope: Vec<F>, /** slow rise (+) or sinking (-) of the whole lower air, mm/s */ pub heave: Vec<F>, tower: Tower, /** kg/m2 */ pub ground: F, pub balance: f32, /** sea-level warmth at the year's end, K; how parched the country is; heat given back where water sinks */ pub low: F, pub parch: F, pub back: f32, store: F, pub secs: Vec<(String, f64)>,
}
/// Saturated vapour density, kg/m3 (Magnus form over water, WMO; PRIOR).
#[inline(always)] pub fn qsat(t: f32) -> f32 { let c = (t - 273.15).clamp(-90.0, 90.0); 611.2 * exp(17.62 * c / (243.12 + c)) / (461.5 * t.max(120.0)) }
/// Mean of max(T, 0) over a month's weather with spread s: soft ramp close to the normal-law integral.
#[inline(always)] pub fn above(t: f32, s: f32) -> f32 { let k = s * 0.56; let x = t / k; if x > 30.0 { t } else { k * ln(1.0 + exp(x)) } }
#[inline(always)] pub fn share_below(t: f32, s: f32) -> f32 { 1.0 / (1.0 + exp((t / (s * 0.56)).clamp(-30.0, 30.0))) }
/// Share of light the ground below a cloudless sky sends back, and the sea, snow and ice under this mix of stars.
/// Ice is darker under a red star: Shields et al. 2013 (ABSTRACT); the planet's own light sent back varies by some 40 % between F and M stars (Rushby et al., SECONDHAND).
pub fn snow_albedo(red: f32) -> f32 { mix(0.68, 0.40, red.clamp(0.0, 1.0)) } pub fn ice_albedo(red: f32) -> f32 { mix(0.52, 0.28, red.clamp(0.0, 1.0)) }
/// Where surface water is cold enough to sink but still open.
fn sink(t: f32) -> f32 { smooth(290.0, 276.0, t) * smooth(264.0, 271.0, t) + 1e-3 }
const SPREAD: f32 = 4.5; // K, day-to-day weather within a month (PRIOR; 3 to 6 in positive-degree-day melt models)
impl Climate {
    pub fn new(r: Rec, n: usize, h: F, depth: F, sea: F) -> Climate { let g = Grid::new(n); let c = g.c; let tower = Tower::new(&g); let z = || vec![vec![0f32; c]; M]; Climate { h, depth, sea, t: z(), rain: z(), evap: z(), pet: z(), vap: z(), snow: z(), soil: z(), cloud: vec![vec![0.42; c]; M], hum: z(), wind: vec![vec![[0.0; 3]; c]; M], gust: z(), flake: z(), run: z(), cur: vec![[0.0; 3]; c], ice: vec![0.0; c], rise: vec![0.0; c], bud: Budget::default(), upslope: z(), heave: z(), tower, ground: vec![0.0; c], balance: 0.0, low: vec![], parch: vec![], back: 0.0, store: vec![], secs: vec![], r, g } }
    /// Mean starlight on level ground at the top of the air over a month, W/m2, and the mean height of the star while it is up (sine).
    pub fn sun(&self, d: V, m: usize) -> (f32, f32) {
        let r = &self.r; if r.locked { let mu = d[0].max(0.0); return (r.flux() * mu, mu.max(0.05)) } let pi = std::f64::consts::PI; let (mut s, mut w, mut up) = (0f64, 0f64, 0f64);
        for k in 0..3 { let a = 2.0 * pi * (m as f64 + (k as f64 + 0.5) / 3.0) / M as f64; for st in &r.stars { let b = a; let _ = st.lag; let sd = sin(r.tilt as f64 * pi / 180.0) * sin(b); let cd = (1.0 - sd * sd).sqrt(); let sl = d[2] as f64; let cl = (1.0 - sl * sl).max(1e-9).sqrt(); let x = -(sl * sd) / (cl * cd); let h = if x <= -1.0 { pi } else if x >= 1.0 { 0.0 } else { pi / 2.0 - asin(x as f32) as f64 };
            let near = 1.0 + 2.0 * r.ecc as f64 * cos(a - 2.0 * pi * r.peri as f64); let q = (h * sl * sd + cl * cd * sin(h)) / pi; s += q * near * st.flux as f64 / 3.0; w += h / pi * st.flux as f64; up += q * st.flux as f64; } }
        (s.max(0.0) as f32, if w > 0.0 { (up / w) as f32 } else { 0.05 })
    }
    /// Infrared lost to space, W/m2, and its slope. A grey layer whose depth grows with warmth; on Earth it gives 203.3 + 2.09 (T - 273.15)
    /// within 2 W/m2 from -25 to 27 C (North, Cahalan & Coakley 1981 values, PRIOR; layer law DERIVED to match them).
    pub fn lost(&self, t: f32) -> (f32, f32) { let f = |t: f32| { let tau = 0.883 * self.r.green * exp(0.012 * (t - 288.0)) * mix(0.35, 1.0, (self.r.p0 / 1.013e5).min(1.0)); SB * t * t * t * t / (1.0 + 0.75 * tau) }; let a = f(t); (a, (f(t + 0.5) - f(t - 0.5)).max(0.3)) }
    /// Air over land is lighter and a warm wet ground hides it: share of light sent back by the whole column.
    pub fn albedo(&self, i: usize, m: usize, mu: f32, red: f32) -> f32 {
        let cl = self.cloud[m][i]; let t = self.t[m][i]; let low = 1.0 - mu.min(1.0); let sea = 0.05 + 0.10 * low * low; let ice = ice_albedo(red); let sn = self.snow[m][i]; let wood = smooth(0.25, 0.8, self.soil[m][i]) * smooth(268.0, 280.0, self.warm(i));
        let bare = mix(0.33, 0.15, smooth(0.05, 0.6, self.soil[m][i])); let ns = snow_albedo(red); let cover = sn / (sn + 12.0); let land = mix(bare, mix(ns, 0.30, wood), cover); let land = if self.ice[i] > 20.0 { ns.min(0.72) } else { land };
        let frozen = share_below(t - 270.6, 2.2); let water = mix(sea, ice + 0.10 * (ns - ice), frozen); let g = mix(land, water, self.sea[i]);
        let gas = mix(0.095, 0.03, red.clamp(0.0, 1.0)) * self.r.p0 / 1.013e5; let clear = gas + (1.0 - gas) * (1.0 - gas) * 0.92 * g; let white = 0.232 + 0.22 * low; (1.0 - cl) * clear + cl * (white + (1.0 - white) * (1.0 - white) * 0.95 * g)
    }
    fn warm(&self, i: usize) -> f32 { let mut a = 0f32; for m in 0..M { a = a.max(self.t[m][i]) } a }
    /// Runs the year round `years` times and keeps the last.
    pub fn run_all(&mut self, years: usize) { self.run(years, true) }
    /// Settles on a grid half as fine first, then two more years here.
    pub fn quick(r: Rec, n: usize, h: F, depth: F, sea: F) -> Climate {
        let half = |a: &F, land_only: Option<&F>| -> F { let m = n / 2; let mut o = vec![0f32; 6 * m * m]; let mut w = vec![0f32; o.len()]; for i in 0..a.len() { let k = i / (n * n) * m * m + i / n % n / 2 * m + i % n / 2; let q = land_only.map_or(1.0, |s| 1.0 - s[i] + 1e-6); o[k] += a[i] * q; w[k] += q } for i in 0..o.len() { o[i] /= w[i] } o };
        let s2: F = half(&sea, None).iter().map(|x| if *x > 0.5 { 1.0 } else { 0.0 }).collect(); let mut a = Climate::new(r.clone(), n / 2, half(&h, Some(&sea)).iter().zip(&s2).map(|(h, s)| h * (1.0 - s)).collect(), half(&depth, None), s2); a.run(6, true);
        let mut b = Climate::new(r, n, h, depth, sea); let up = |x: &F, b: &Climate| -> F { (0..b.g.c).map(|i| a.g.read(x, b.g.dir[i])).collect() }; for m in 0..M { b.t[m] = up(&a.t[m], &b); for i in 0..b.g.c { b.t[m][i] += b.r.lapse() * (a.g.read(&a.h, b.g.dir[i]) - b.h[i]) } b.snow[m] = up(&a.snow[m], &b); b.soil[m] = up(&a.soil[m], &b); b.cloud[m] = up(&a.cloud[m], &b); b.vap[m] = up(&a.vap[m], &b); b.wind[m] = (0..b.g.c).map(|i| { let (k, w) = a.g.four(b.g.dir[i]); let mut v = [0.0; 3]; for q in 0..4 { v = mad(v, a.wind[m][k[q]], w[q]) } v }).collect(); b.gust[m] = up(&a.gust[m], &b); }
        b.low = up(&a.low, &b); b.parch = up(&a.parch, &b); b.ground = up(&a.ground, &b); b.store = up(&a.store, &b); b.ice = up(&a.ice, &b); b.back = a.back; b.secs = a.secs.iter().filter(|x| x.0 == "climate, all").map(|x| ("coarse start".into(), x.1)).collect(); b.run(2, false); b
    }
    fn run(&mut self, years: usize, fresh: bool) {
        let c = self.g.c; let r = self.r.clone(); let red = r.red(); let a2 = r.radius * r.radius; let lapse = r.lapse(); let dt = r.span() / M as f32; let clock = std::time::Instant::now(); let mut spent = [0f64; 5];
        let sun: Vec<Vec<[f32; 2]>> = (0..M).map(|m| (0..c).map(|i| { let s = self.sun(self.g.dir[i], m); [s.0, s.1] }).collect()).collect();
        // sharing of heat between neighbours, W/m2/K on the unit sphere. 0.44 for Earth (FIT, near North's 0.55 with the currents taken out); by pressure, heat capacity and spin after Williams & Kasting 1997
        // (their square of the spin is softened to its first power and held within limits, since models of slow worlds show less: OURS)
        let spin = (r.omega() / 7.292e-5).max(0.02); let base = 0.42 * (r.p0 / 1.013e5) * (r.cp / 1004.6) * (1.0 / spin).clamp(0.25, 5.0);
        let share: Vec<f32> = (0..c).map(|i| base * (0.65 + 0.75 * (1.0 - self.g.dir[i][2] * self.g.dir[i][2]))).collect();
        let dif: Vec<[f32; 4]> = (0..c).map(|i| { let mut o = [0.0; 4]; for q in 0..4 { let j = self.g.nb[i][q] as usize; let both = if self.sea[i] > 0.5 && self.sea[j] > 0.5 { 0.10 } else { 0.0 }; let high = exp(-0.5 * (self.h[i] + self.h[j]) / 2200.0 * (r.g / 9.81)); o[q] = (0.5 * (share[i] + share[j]) * high + both) * self.g.geo[i][q] } o }).collect();
        // heat held: air column, 2 m of ground, and the mixed top 60 m of sea (Earth-like depth; PRIOR 50 to 75)
        let air = r.p0 / r.g * r.cp; let hold: Vec<f32> = (0..c).map(|i| air + mix(4.0e6, 4.1e6 * 60.0, self.sea[i])).collect(); let area = self.g.area.clone();
        // start: yearly mean balance
        let mut sl = vec![0f32; c]; if !fresh { sl = self.low.clone() } else { for i in 0..c { let s: f32 = (0..M).map(|m| sun[m][i][0]).sum::<f32>() / M as f32; sl[i] = 262.0 + 38.0 * (s / 420.0).min(1.0); } } let nil = vec![[0f32; 4]; c];
        if fresh { for m in 0..M { for i in 0..c { self.t[m][i] = sl[i] - lapse * self.h[i]; self.soil[m][i] = 0.4 } } }
        for _ in 0..if fresh { 5 } else { 0 } { let (mut b, mut own) = (vec![0f32; c], vec![0f32; c]); for i in 0..c { let mut s = 0.0; for m in 0..M { s += sun[m][i][0] * (1.0 - self.albedo(i, m, sun[m][i][1], red)) / M as f32 } let (l, k) = self.lost(sl[i] - 0.4 * lapse * self.h[i]); own[i] = k * area[i]; b[i] = (s - l + k * sl[i]) * area[i]; }
            for _ in 0..3 { let k = self.g.skew(&sl, &dif); let b2: F = b.iter().zip(&k).map(|(p, q)| p + q).collect(); self.tower.solve(&dif, &nil, &own, &b2, &mut sl, 2); } for m in 0..M { for i in 0..c { self.t[m][i] = sl[i] - lapse * self.h[i] } } }
        let mut hold_soil = vec![75f32; c]; let mut snow = vec![0f32; c]; let mut vap: F = (0..c).map(|i| 0.5 * self.vapour_full(self.t[0][i])).collect(); let mut adv = nil.clone(); let mut cool = vec![0f32; c]; let mut deep = vec![0f32; c]; let mut tame = 1f32; let mut back = self.back; if !fresh { hold_soil = self.store.clone(); snow = self.snow[M - 1].clone(); vap = self.vap[M - 1].clone(); self.currents(&mut adv, &mut cool, &mut deep, &sl); }
        let mut parch = if fresh { vec![0.4f32; c] } else { self.parch.clone() };
        let g_nb = self.g.nb.clone(); let near: F = self.g.wide(&self.sea, 12 * (self.g.n / 32) * (self.g.n / 32)).iter().map(|s| 0.05 + smooth(0.95, 0.4, *s)).collect();
        for yr in 0..years { let last = yr + 1 == years; let snow0 = snow.clone(); let (soil0, vap0, ground0) = (hold_soil.clone(), vap.clone(), self.ground.clone()); let mut bud = Budget::default(); let mut gain = 0f64; let mut left = vec![0f32; c]; let mut held = vec![0f32; c];
            for m in 0..M { let c0 = clock.elapsed().as_secs_f64();
                // --- heat
                let (mut b, mut own) = (vec![0f32; c], vec![0f32; c]); { let s = &*self; let (pb, slr, dr, cr) = (P(b.as_mut_ptr()), &sl, &deep, &cool); let po = P(own.as_mut_ptr()); let ad = &adv; let sn = &sun[m]; let hl = &hold; let bk = back; let nr = &near; let tm_ = tame;
                    s.g.each(|i, o| { let up = s.sea[i]; let q = sn[i][0] * (1.0 - s.albedo(i, m, sn[i][1], red)); let (l, k) = s.lost(slr[i] - 0.4 * lapse * s.h[i]); let frozen = up * share_below(slr[i] - 270.6, 2.2); let h = mix(hl[i], air + 3.0e7, frozen) / dt; let w = tm_ * cr[i] * (1.0 - frozen); let carried: f32 = tm_ * ad[i].iter().sum::<f32>(); o[0] = (q - l + k * slr[i] + h * slr[i] + w * dr[i] + bk * up * sink(slr[i]) * nr[i]) * area[i]; po.slice(i, 1)[0] = (k + h + w) * area[i] + carried; }, pb); }
                let before = sl.clone(); let held_adv: Vec<[f32; 4]>; let adv_: &[[f32; 4]] = if tame < 1.0 { held_adv = adv.iter().map(|a| a.map(|x| x * tame)).collect(); &held_adv } else { &adv }; for _ in 0..2 { let k = self.g.skew(&sl, &dif); let b2: F = b.iter().zip(&k).map(|(p, q)| p + q).collect(); self.tower.solve(&dif, adv_, &own, &b2, &mut sl, 1); } { let s: f32 = 0.0; let _ = s; } 
                // dry sunlit ground is not cooled by evaporation, and a deep dry layer of air mixes over it (9.8 K/km against 6.5): up to 9 K warmer (FIT to deserts); snow in the dark chills the lowest air
                let pm = (m + M - 1) % M; let mut low = sl.clone(); for i in 0..c { let land = 1.0 - self.sea[i]; let dry = parch[i]; let hot = 9.0 * dry * smooth(120.0, 420.0, sun[m][i][0]); let chill = 5.0 * smooth(5.0, 40.0, self.snow[pm][i]) * smooth(160.0, 20.0, sun[m][i][0]); low[i] += land * (hot - chill); self.t[m][i] = low[i] - lapse * self.h[i]; }
                // heat the currents and the rising deep water took from the surface comes out again where water sinks: cold open sea. Exactly as much, a month later
                { let (mut took, mut w) = (0f64, 0f64); for i in 0..c { if self.sea[i] < 0.5 { continue } let fr = share_below(before[i] - 270.6, 2.2); let mut q = cool[i] * (1.0 - fr) * (sl[i] - deep[i]) * area[i]; for z in 0..4 { q += adv[i][z] * (sl[i] - sl[g_nb[i][z] as usize]); } took += q as f64; w += (sink(sl[i]) * near[i] * area[i]) as f64 } let need = took * tame as f64 / w.max(1e-6); back = need.clamp(-60.0, 160.0) as f32;
                    // where too little open cold sea is left to give the heat back, the currents that took it must be weaker
                    if need > 160.0 { tame = (tame * (160.0 / need) as f32).max(0.02) } else { tame = (tame * 1.15).min(1.0) } }
                let c1 = clock.elapsed().as_secs_f64(); spent[0] += c1 - c0;
                // --- wind
                self.blow(m, &low); let c2 = clock.elapsed().as_secs_f64(); spent[1] += c2 - c1;
                // --- water
                self.water(m, dt, &sun[m], &mut vap, &mut hold_soil, &mut snow, &mut bud, a2); spent[2] += clock.elapsed().as_secs_f64() - c2;
                for i in 0..c { let _ = 0; let icy = self.sea[i] * share_below(before[i] - 270.6, 2.2); left[i] += (sl[i] - before[i]) * mix(hold[i], air + 3.0e7, icy) * area[i] / r.span(); held[i] += self.lost(sl[i]).1 / M as f32; } if last { for i in 0..c { gain += (area[i] * (sun[m][i][0] * (1.0 - self.albedo(i, m, sun[m][i][1], red)) - self.lost(sl[i] - 0.4 * lapse * self.h[i]).0)) as f64 } }
            }
            // snow left after a full year turns to ice and leaves the count as growth of glaciers, which on Earth breaks off or melts at the snout
            for i in 0..c { let left = (snow[i] - snow0[i]).max(0.0).min(snow[i]); self.ice[i] = if yr == 0 && fresh { 0.0 } else { left }; if snow[i] > 300.0 { let x = snow[i] - 300.0; snow[i] = 300.0; bud.ice_growth += (x * area[i] * a2) as f64 } }
            let tot = |a: &F, b: &F, land: bool| -> f64 { let mut s = 0f64; for i in 0..c { s += ((a[i] - b[i]) * area[i] * a2 * if land { 1.0 - self.sea[i] } else { 1.0 }) as f64 } s }; bud.ground_change = tot(&hold_soil, &soil0, true) + tot(&self.ground, &ground0, true) + { let mut s = 0f64; for i in 0..c { s += ((snow[i] - snow0[i]) * area[i] * a2) as f64 } s }; bud.air_change = tot(&vap, &vap0, false); let k = 365.25 * 86400.0 / r.span() as f64; for v in [&mut bud.sea_evap, &mut bud.sea_rain, &mut bud.land_evap, &mut bud.land_rain, &mut bud.runoff, &mut bud.ice_growth, &mut bud.ground_change, &mut bud.air_change, &mut bud.clipped] { *v *= k } self.bud = bud; self.balance = (gain / M as f64 / (4.0 * std::f64::consts::PI)) as f32;
            // how parched the country is, over some 500 km and the whole year, half from the year before
            let now: F = (0..c).map(|i| 1.0 - smooth(0.05, 0.6, (0..M).map(|m| self.soil[m][i]).sum::<f32>() / M as f32)).collect(); let now = self.g.wide(&now, 4 * (self.g.n / 32) * (self.g.n / 32)); for i in 0..c { parch[i] = 0.5 * (parch[i] + now[i]) }
            // the sea takes decades to settle: move at once to the yearly balance that the heat still flowing in points to
            if fresh && yr + 3 < years { let own: F = (0..c).map(|i| held[i] * area[i] + adv[i].iter().sum::<f32>()).collect(); let mut up = vec![0f32; c]; self.tower.solve(&dif, &adv, &own, &left, &mut up, 5); for i in 0..c { sl[i] += up[i].clamp(-12.0, 12.0) * 0.9 } }
            let c3 = clock.elapsed().as_secs_f64(); if !last { self.currents(&mut adv, &mut cool, &mut deep, &sl); } spent[3] += clock.elapsed().as_secs_f64() - c3;
        }
        self.low = sl; self.parch = parch; self.back = back; self.store = hold_soil;
        for (k, n) in ["heat", "wind", "water", "currents"].iter().enumerate() { self.secs.push((n.to_string(), spent[k])) } self.secs.push(("climate, all".into(), clock.elapsed().as_secs_f64()));
    }
    /// Vapour a full column holds, kg/m2: density at the ground times the height over which it thins, about 2.5 km on Earth (PRIOR).
    #[inline(always)] pub fn vapour_full(&self, t: f32) -> f32 { qsat(t) * 2500.0 * (9.81 / self.r.g) }
    fn blow(&mut self, m: usize, sl: &F) {
        let (g, r) = (&self.g, &self.r); let c = g.c; let om = r.omega(); let rho = r.rho(); let pi = std::f32::consts::PI; const B: usize = 90;
        // zonal means and their departures, both smoothed: the lowest air feels some hundreds of km
        let wide = g.wide(sl, 9 * (g.n / 32) * (g.n / 32)); let mut z = [0f32; B]; let mut w = [0f32; B]; for i in 0..c { let k = (((g.dir[i][2] + 1.0) * 0.5 * B as f32) as usize).min(B - 1); z[k] += wide[i] * g.area[i]; w[k] += g.area[i]; } for k in 0..B { z[k] /= w[k].max(1e-9) } for _ in 0..3 { let q = z; for k in 0..B { z[k] = 0.5 * q[k] + 0.25 * (q[k.saturating_sub(1)] + q[(k + 1).min(B - 1)]) } }
        let zone = |s: f32| { let x = ((s + 1.0) * 0.5 * B as f32 - 0.5).clamp(0.0, B as f32 - 1.001); let i = x as usize; z[i] + (z[i + 1] - z[i]) * (x - i as f32) };
        // rising belt: where the zonal warmth peaks, held back toward the equator (it follows the warmest sea by about half; FIT)
        const Q: usize = 36; let mut mt = [[0f32; 2]; Q]; let peak = z.iter().cloned().fold(0.0, f32::max); let sector = |d: V| (atan2(d[1], d[0]) / (2.0 * pi) + 0.5) * Q as f32;
        for i in 0..c { let q = (sector(g.dir[i]) as usize).min(Q - 1); let e = exp(((wide[i] - peak) * 0.9).clamp(-40.0, 20.0)) * g.area[i]; mt[q][0] += e; mt[q][1] += e * g.lat[i]; }
        for _ in 0..8 { let o = mt; for q in 0..Q { for k in 0..2 { mt[q][k] = 0.5 * o[q][k] + 0.25 * (o[(q + 1) % Q][k] + o[(q + Q - 1) % Q][k]); } } }
        let itcz = |d: V| -> f32 { let x = sector(d) - 0.5; let i = x.floor(); let p = x - i; let i = (i as i32).rem_euclid(Q as i32) as usize; let f = |k: usize| mt[k][1] / mt[k][0].max(1e-20); 0.5 * mix(f(i), f((i + 1) % Q), p) };
        // half width of the overturning cells: 30 degrees on Earth. Wider on slow worlds, narrower on fast ones (Kaspi & Showman 2015, ABSTRACT); the power -0.4 is OURS, between the theories' -1 and -1/3
        let spin = om / 7.292e-5; let half = (30.0 * pow(spin.max(0.01), -0.4)).clamp(7.0, 85.0) * pi / 180.0; let swing = r.locked;
        let warm = z.iter().cloned().fold(0.0, f32::max) - 0.5 * (z[0] + z[B - 1]); let strong = 600.0 * (warm / 45.0).clamp(0.2, 1.8) * (r.p0 / 1.013e5);
        // pressure of the belts: low under the rising air, high at the cells' edge, low again under the storms, high at the pole; more belts where there is room
        let belts = |lat: f32, d: V| -> f32 { if swing { return 0.0 } let x = (lat - itcz(d)) / half; let a = x.abs(); let damp = if a < 1.0 { 1.0 } else { exp(-0.35 * (a - 1.0)) }; let edge = 1.0 - smooth(0.92, 1.0, lat.abs() / (pi / 2.0)); -strong * cos((pi * a.min(12.0)) as f64) as f32 * damp * edge };
        // warm ground lowers the pressure: Lindzen & Nigam 1987 (ABSTRACT): rho g H / T for a layer about 3 km deep, 122 Pa/K, of which two thirds is left after the air above gives way (FIT)
        let kt = 130.0 * (r.p0 / 1.013e5) * (9.81 / r.g).min(2.0); let wob = 10.0 * pi / 180.0 * (half / 0.5236).min(1.6); let mut p = vec![0f32; c]; { let (wd, pp) = (&wide, P(p.as_mut_ptr())); g.each(|i, o| { let t = wd[i] - if swing { 0.0 } else { zone(g.dir[i][2]) }; let w = wob; o[0] = 0.4 * belts(g.lat[i], g.dir[i]) + 0.3 * (belts(g.lat[i] - w, g.dir[i]) + belts(g.lat[i] + w, g.dir[i])) - kt * t }, pp); }
        // the moist layer near the ground has to climb over land above it: slope of heights spread over about 200 km
        let hs = g.blur(&self.h, 2 * (g.n / 64).max(1)); let (sea, tm) = (&self.sea, &wide); let r1 = 1.0 / r.radius; let mut u = vec![[0f32; 3]; c]; let mut gu = vec![0f32; c]; let mut us = vec![0f32; c]; let (pg, ps) = (P(gu.as_mut_ptr()), P(us.as_mut_ptr())); let pu = P(u.as_mut_ptr() as *mut f32); let kk = if swing { 0.35 } else { 1.0 };
        g.each(|i, o| { let d = g.dir[i]; let f = 2.0 * om * d[2]; let e = scale(g.grad(&p, i), -kk * r1 / rho);
            // friction against turning: rates of 1.8e-5 over sea and 4.5e-5 1/s over land turn the wind 10 to 25 degrees across the isobars at 45 degrees (FIT to that)
            let k = mix(3.0e-5, 1.8e-5, sea[i]); let dn = 1.0 / (k * k + f * f); let v = scale(mad(scale(e, k), cross(d, e), -f), dn);
            // westerlies strengthen with height where it cools poleward (thermal wind at 1500 m)
            let gt = scale(g.grad(tm, i), r1); let fl = if f.abs() < 3e-5 { 3e-5 * if f < 0.0 { -1.0 } else { 1.0 } } else { f }; let th = scale(cross(d, gt), r.g * 1500.0 / (fl * 285.0)); let s = smooth(0.8e-5, 5e-5, f.abs()); let cap = (18.0 / len(th).max(1e-6)).min(1.0); let mut v = mad(v, th, s * cap);
            // a locked world: air aloft streams east from the hot face (superrotation; Showman & Polvani 2011, PRIOR)
            if swing { v = mad(v, east(d), 7.0 * (1.0 - d[2] * d[2])) }
            // high ground turns the wind along itself: the part that would climb is let through by the height against 1.5 km (blocked flow, Froude number; PRIOR)
            let gh = scale(g.grad(&hs, i), r1); let sl = len(gh); if sl > 1e-5 { let n = scale(gh, 1.0 / sl); let a = dot(v, n); if a > 0.0 { let stop = smooth(0.0008, 0.012, sl) * 0.6; v = mad(v, n, -a * stop); let along = cross(d, n); let sgn = if dot(v, along) >= 0.0 { 1.0 } else { -1.0 }; v = mad(v, along, sgn * a * stop * 0.6); } }
            let sp = len(v); let v = scale(v, (24.0 / sp.max(1e-6)).min(1.0)); pu.slice(3 * i, 3).copy_from_slice(&v); let storm = (len(gt) / 8.0e-6).min(1.1) * s; pg.slice(i, 1)[0] = storm; o[0] = dot(v, gh).max(0.0) }, ps);
        // Air that moves toward a pole must rise and air that moves toward the equator must sink, to keep its spin (Sverdrup balance, beta v = f dw/dz, over 3 km). This is what
        // dries the west side of continents in the horse latitudes and waters the east side (Rodwell & Hoskins 2001 for the pattern, PRIOR)
        let beta = 2.0 * om / r.radius; let mut hv = vec![0f32; c]; { let ur = &u; g.each(|i, o| { let d = g.dir[i]; let e = east(d); let n = cross(d, e); let f = 2.0 * om * d[2]; let fa = f.abs().max(2.5e-5); let v = dot(ur[i], n) * if d[2] >= 0.0 { 1.0 } else { -1.0 }; let cz = (1.0 - d[2] * d[2]).sqrt(); o[0] = (beta * cz * v / fa * 3.0e6 * smooth(0.02, 0.25, d[2].abs())).clamp(-6.0, 6.0) }, P(hv.as_mut_ptr())); } self.heave[m] = if swing { vec![0.0; c] } else { g.blur(&hv, (g.n / 32) * (g.n / 32)) };
        self.wind[m] = u; self.gust[m] = gu; self.upslope[m] = us;
    }
    #[allow(clippy::too_many_arguments)] fn water(&mut self, m: usize, dt: f32, sun: &[[f32; 2]], vap: &mut F, soil: &mut F, snow: &mut F, bud: &mut Budget, a2: f32) {
        let g = &self.g; let r = &self.r; let c = g.c; let rad = r.radius; let red = r.red(); const LV: f32 = 2.5e6;
        // carried by the wind, kg/s per kg/m2: speed times edge length, upwind; and mixed by weather systems
        let mut dif = vec![[0f32; 4]; c]; let mut adv = vec![[0f32; 4]; c]; let mut out = vec![0f32; c]; let (u, st) = (&self.wind[m], &self.gust[m]); let (pd, pa) = (P(dif.as_mut_ptr() as *mut f32), P(adv.as_mut_ptr() as *mut f32));
        g.each(|i, o| { let mut s = 0.0; for q in 0..4 { let j = g.nb[i][q] as usize; let n = g.nrm[i][q]; let l = g.el[i][q] * rad;
            // symmetric on both sides of the edge, so what goes out goes in
            let (a, b) = if i < j { (i, j) } else { (j, i) }; let v = 0.6 * 0.5 * dot([u[a][0] + u[b][0], u[a][1] + u[b][1], u[a][2] + u[b][2]], n); let fl = v * l; s += fl.max(0.0); pa.slice(4 * i + q, 1)[0] = (-fl).max(0.0); pd.slice(4 * i + q, 1)[0] = (1.0e6 + 3.0e6 * 0.5 * (st[a] + st[b])) * g.geo[i][q] * exp(-(self.h[i] - self.h[j]).abs() / 900.0) * exp(-self.h[i].max(self.h[j]) / 2500.0); } o[0] = s }, P(out.as_mut_ptr()));
        let cap: f32 = 150.0; let mut full = vec![0f32; c]; let mut pet = vec![0f32; c]; let mut sup = vec![0f32; c]; let (pp, pu) = (P(pet.as_mut_ptr()), P(sup.as_mut_ptr())); let soil_ = &*soil; let me = &*self;
        g.each(|i, o| { let t = me.t[m][i]; o[0] = me.vapour_full(t); let s = sun[i][0]; let al = me.albedo(i, m, sun[i][1], red); let cl = me.cloud[m][i];
            // light that reaches and stays in the ground less the infrared it loses on balance; Priestley & Taylor 1972 (PRIOR): 1.26 of the equilibrium rate
            let net = (0.80 * s * (1.0 - al) - (38.0 + 55.0 * (1.0 - cl))).max(0.06 * s); let slope = 4098.0 * 610.8 * exp(17.27 * (t - 273.15) / (t - 35.85).max(100.0)) / ((t - 35.85) * (t - 35.85)).max(1e4); let gam = 66.0 * r.p0 / 1.013e5; let e = 1.26 * slope / (slope + gam) * net / LV * smooth(262.0, 276.0, t);
            // what the ground can give: soil water falls off below half full (Manabe's bucket, PRIOR), and no more than there is
            pp.slice(i, 1)[0] = e; let w = soil_[i] / cap; pu.slice(i, 1)[0] = (e * (w / 0.35).min(1.0)).min(soil_[i] / dt * 0.95); }, P(full.as_mut_ptr()));
        // rain by humidity of the whole column: exp(11.4 (r - 0.522)) mm a day over warm seas, Bretherton, Peters & Back 2004 (ABSTRACT); colder columns hold and drop less, by the water they can hold (OURS)
        let day = 1.0 / 86400.0; let mut x = vap.clone(); let old = vap.clone(); let area = &g.area; let (sea, tm, slope, heave) = (&self.sea, &self.t[m], &self.upslope[m], &self.heave[m]); let mut ev0 = vec![0f32; c]; let mut ek = vec![0f32; c];
        let (pe, pk) = (P(ev0.as_mut_ptr()), P(ek.as_mut_ptr())); par(24, |q| for i in q * c / 24..(q + 1) * c / 24 { let v = len(u[i]); let gs = 3.0 + 4.5 * st[i]; let sp = (v * v + gs * gs).sqrt(); let ice = share_below(tm[i] - 270.6, 2.2); let q = qsat(tm[i]); let k = 1.35e-3 * sp * sea[i] * (1.0 - 0.95 * ice); let lim = (0.95 * sun[i][0] * 0.75 / LV + 2.0e-5) * sea[i];
            // open sea: bulk formula, exchange 1.35e-3 (PRIOR 1.1 to 1.5e-3); air near the water is 62 % full plus a third of the column's humidity
            let e0 = (k * q * 0.4).min(lim); pe.slice(i, 1)[0] = e0 + sup[i] * (1.0 - sea[i]); pk.slice(i, 1)[0] = e0 * 0.55 / full[i]; });
        let parts = |i: usize, w: f32| -> (f32, f32) { let f = full[i]; let h = (w / f).min(1.6); let hv = h + 0.15 * heave[i] / 3.0; let by = pow((f / 62.0).max(1e-4), 0.75); let p = exp(11.4 * (hv.min(1.5) - 0.522)) * day * by; let lid = 14.0 * day; let g1 = 1.0 / (1.0 + p / lid); let p = p * g1; let lift = 0.04 * slope[i] * qsat(tm[i]) * smooth(0.25, 0.85, hv); let sat_ = 0.82 * f; let (ov, dov) = if w > sat_ { ((w - sat_) / 21600.0, 1.0 / 21600.0) } else { (0.0, 0.0) }; let p1 = (p + lift + ov).min(w / 14400.0); let dp = (11.4 / f * p * g1).min(p1 / w.max(1e-6) * 12.0) + if hv > 0.25 && hv < 0.85 { 0.04 * slope[i] * qsat(tm[i]) * 1.6 / f } else { 0.0 } + dov; (p1, dp) };
        for _ in 0..5 { let mut own = vec![0f32; c]; let mut b = vec![0f32; c]; let pb = P(b.as_mut_ptr()); let ks = g.skew(&x, &dif); let xs = &x; g.each(|i, o| { let (p, dp) = parts(i, xs[i]); let a = area[i] * a2; o[0] = out[i] + (dp + ek[i] + 1.0 / dt) * a; pb.slice(i, 1)[0] = (ev0[i] - p + dp * xs[i] + old[i] / dt) * a + ks[i]; }, P(own.as_mut_ptr())); self.tower.solve(&dif, &adv, &own, &b, &mut x, 1); for v in x.iter_mut() { *v = v.max(0.0) } }
        // the rain is what is left of the balance itself, so nothing is made or lost whatever the solver left over
        let ks = g.skew(&x, &dif);
        let mut fall = vec![0f32; c]; let (mut wet, mut owed) = (0f64, 0f64);
        for i in 0..c { let a = area[i] * a2; let mut flow = ks[i] - out[i] * x[i]; for q in 0..4 { let j = g.nb[i][q] as usize; flow += adv[i][q] * x[j] + dif[i][q] * (x[j] - x[i]); } let p = ev0[i] - ek[i] * x[i] + flow / a - (x[i] - old[i]) / dt; fall[i] = p; if p > 0.0 { wet += (p * a) as f64 } else { owed -= (p * a) as f64 } }
        // where the balance asks for less than no rain (very dry air) it is held at none, and what that would add to the world is taken off the rain that fell elsewhere this month
        let keep = ((wet - owed) / wet.max(1e-9)).clamp(0.0, 1.0) as f32; bud.clipped += owed * dt as f64;
        for i in 0..c { let a = area[i] * a2; let e = ev0[i] - ek[i] * x[i]; let p = fall[i].max(0.0) * keep;
            let t = tm[i]; let fl = share_below(t - 274.2, SPREAD); let land = 1.0 - sea[i]; let se = (ev0[i] - sup[i] * land) - ek[i] * x[i]; let sn = p * fl * if sea[i] > 0.5 { share_below(t - 270.6, 2.2) } else { 1.0 };
            // melt: 4.5 kg a square metre a day for each degree above freezing (degree-day factors 3 to 8, PRIOR)
            let have = snow[i] + sn * dt; let melt = (4.5 / 86400.0 * above(t - 273.15, SPREAD) * dt).min(have); snow[i] = have - melt; let le = sup[i];
            if land > 0.0 { let w = soil[i] + (p - le) * dt - (have - snow[i] + 0.0) * 0.0 - sn * dt + melt; let over = (w - cap).max(0.0); let quick = 0.0; let lo = w.min(cap); soil[i] = lo.max(0.0); let need = (-lo).max(0.0); self.ground[i] += over - need;
                // ground water drains to the streams over about three months
                let q = self.ground[i] * (1.0 - exp(-dt / (90.0 * 86400.0))); self.ground[i] -= q; self.run[m][i] = (q + quick) / dt; } else { self.run[m][i] = 0.0; soil[i] = cap }
            let w = (a * dt) as f64; bud.sea_rain += p as f64 * w * sea[i] as f64; bud.land_rain += p as f64 * w * land as f64; bud.sea_evap += se as f64 * w; bud.land_evap += (le * land) as f64 * w; bud.runoff += (self.run[m][i] * land) as f64 * w;
            self.rain[m][i] = p; self.evap[m][i] = e; self.flake[m][i] = fl; self.snow[m][i] = snow[i]; self.soil[m][i] = soil[i] / cap; self.vap[m][i] = x[i]; self.pet[m][i] = pet[i]; let h = (x[i] / full[i] + 0.15 * heave[i] / 3.0).clamp(0.0, 1.2); self.hum[m][i] = h;
            // cloud from humidity, plus the low sheets that lie over cool water under sinking air (Klein & Hartmann 1993, PRIOR)
            let sheet = 0.40 * sea[i] * smooth(0.62, 0.40, h) * smooth(303.0, 291.0, t) * (1.0 - st[i]).max(0.0); self.cloud[m][i] = (0.18 + 0.78 * smooth(0.26, 0.86, h) + sheet).min(0.97); }
        *vap = x;
    }
    /// Gyres from the year's mean wind (Stommel 1948: friction, spin gradient and curl of the wind's drag; PRIOR), drift, and water rising where the wind parts it.
    fn currents(&mut self, adv: &mut [[f32; 4]], cool: &mut F, deep: &mut F, sl: &F) {
        let (g, r) = (&self.g, &self.r); let c = g.c; let om = r.omega(); let rad = r.radius; let mut tau = vec![[0f32; 3]; c]; for m in 0..M { for i in 0..c { let v = self.wind[m][i]; let s = (dot(v, v) + (3.0 + 4.5 * self.gust[m][i]).powi(2)).sqrt(); tau[i] = mad(tau[i], v, r.rho() * 1.4e-3 * s / M as f32); } }
        // friction wide enough for the grid: a western current some 3 cells wide
        let beta0 = 2.0 * om / rad; let fr = beta0 * 3.0 * rad * 1.5708 / g.n as f32; let (mut dif, mut ad, mut own, mut b) = (vec![[0f32; 4]; c], vec![[0f32; 4]; c], vec![0f32; c], vec![0f32; c]); const HT: f32 = 400.0;
        for i in 0..c { let wet = self.sea[i] > 0.5; if !wet { own[i] = 1.0; continue } let e = east(g.dir[i]); let bt = beta0 * (1.0 - g.dir[i][2] * g.dir[i][2]).sqrt(); let mut curl = 0.0; let mut land = 0.0; for q in 0..4 { let j = g.nb[i][q] as usize; let n = g.nrm[i][q]; let sea = self.sea[j] > 0.5; let l = g.el[i][q] * rad; let tj = if sea { tau[j] } else { tau[i] }; curl += dot([0.5 * (tau[i][0] + tj[0]), 0.5 * (tau[i][1] + tj[1]), 0.5 * (tau[i][2] + tj[2])], cross(g.dir[i], n)) * l;
                let k = fr * g.geo[i][q]; let fl = (bt * dot(e, n) * l).max(0.0); if sea { dif[i][q] = k; ad[i][q] = fl; land += fl } else { land += k + fl } } own[i] = land; b[i] = -curl / (1027.0 * HT); }
        let mut psi = vec![0f32; c]; self.tower.solve(&dif, &ad, &own, &b, &mut psi, 12);
        // the warm layer that the gyres fill is thinner where the planet turns slowly: depth goes as the root of the spin (Welander 1959 scaling, PRIOR)
        let thin = (om / 7.292e-5).sqrt().clamp(0.05, 1.4); let mut ek = vec![[0f32; 3]; c]; let mut vol = vec![[0f32; 3]; c]; for i in 0..c { if self.sea[i] <= 0.5 { self.cur[i] = [0.0; 3]; continue } let d = g.dir[i]; let gp = scale(g.grad(&psi, i), 1.0 / rad); let v = cross(d, gp); let f = 2.0 * om * d[2]; let k = 6e-6; ek[i] = scale(mad(scale(tau[i], k), cross(d, tau[i]), -f), 1.0 / (1027.0 * (k * k + f * f))); { let e = len(ek[i]); if e > 3.0 { ek[i] = scale(ek[i], 3.0 / e) } } vol[i] = mad(ek[i], v, 0.7 * HT * thin); { let e = len(vol[i]); if e > 120.0 * thin { vol[i] = scale(vol[i], 120.0 * thin / e) } } let mut u = mad(v, ek[i], 1.0 / 60.0); let s = len(u); if s > 1.6 { u = scale(u, 1.6 / s) } self.cur[i] = u; }
        let frozen: F = (0..c).map(|i| share_below(sl[i] - 270.6, 2.2)).collect(); let cp = 4.1e6f32;
        for i in 0..c { adv[i] = [0.0; 4]; cool[i] = 0.0; self.rise[i] = 0.0; if self.sea[i] <= 0.5 { continue } let mut div = 0.0; for q in 0..4 { let j = g.nb[i][q] as usize; let l = g.el[i][q] * rad; let n = g.nrm[i][q]; if self.sea[j] > 0.5 { let u = 0.5 * (dot(vol[i], n) + dot(vol[j], n)); adv[i][q] = cp * (-u * l).max(0.0) / (rad * rad); div += 0.5 * (dot(ek[i], n) + dot(ek[j], n)) * l; } }
            // the part of the drift that a coast stops is drawn up from below
            let w = (div / (g.area[i] * rad * rad)).max(0.0); self.rise[i] = w; cool[i] = (cp * w * 0.3).min(12.0) * (1.0 - frozen[i]); deep[i] = mix(274.5, sl[i] - 7.0, smooth(279.0, 294.0, sl[i])).min(sl[i]).max(271.3); }
    }
}
