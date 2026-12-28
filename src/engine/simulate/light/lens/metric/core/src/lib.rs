mod dual; mod space; mod trace; mod eye; mod disc;
use {disc::Plain, eye::{options, place, Eye, Frame}, space::Metric, trace::*};
pub const HITS: usize = 3; pub const ROW: usize = 5 + 3 * HITS;
pub struct View { pub m: Metric, pub eye: Eye, pub opt: Opt, pub disc: Vec<[f64; 4]>, pub spin: f64 }
impl View {
    pub fn new(n: &[f64]) -> Option<View> {
        if n.len() != 50 || !matches!(n[34], 0. | 1. | 2. | 3.) { return None; }
        let mut p = [0.; 28];
        p.copy_from_slice(&n[1..29]);
        let m = if n[49] > 0. {
          disc::boson_star(n[49])
        } else {
          Metric {
            kind: n[0] as usize, p, tab: vec![], flat: n[29] > 0.
          }
        };
        let x = if n[48] > 0. {
          [n[30], n[31], n[32]]
        } else {
          place(&m, n[30], n[31], n[32])
        };
        let frame = [Frame::Static, Frame::Carried, Frame::Circular, Frame::Fall][n[34] as usize];
        let eye = Eye::new(&m, x, n[33], frame, n[35], 1., [n[36], n[37], n[38]])?; let q = Plain::new(&m);
        let disc = if n[42] == 0. {
          vec![]
        } else {
          let rin = if n[43] > 0. {
            n[43]
          } else {
            q.inner_edge(60.)
          };
          if n[42] == 1. {
            q.table(rin, q.outer_edge(rin, n[44]), 600)
          } else {
            q.still(rin, n[44], 600)
          }
        };
        let c = if m.kind < 20 { m.p[0] } else { 0. }; let rho = |r: f64| (r + (r * r + 4. * c).sqrt()) / 2.; let edge = if disc.is_empty() { [0., 0.] } else { [rho(disc[0][0]), rho(disc[599][0])] };
        let opt = options(&m, n[39], if n[40] > 0. { Some(n[40]) } else { None }, edge, HITS, n[41] as usize, [n[45], n[46]]); Some(View { eye, opt, disc, spin: n[47], m })
    }
    pub fn ray(&self, d: [f64; 3]) -> [f32; ROW] {
        let y = self.eye.send(d); let e = ray(&self.m, &y, &self.opt); let mut o = [0f32; ROW]; o[0] = e.status as f32; let mut g = if self.m.flat { 1. / y[4].max(1e-9) } else { 1. };
        if e.status == ESCAPED || e.status == FARSKY { let w = way(&self.m, &e); for i in 0..3 { o[1 + i] = w[i] as f32; } }
        if e.status == SURFACE {
          let r = (e.y[1] * e.y[1] + e.y[2] * e.y[2] + e.y[3] * e.y[3]).sqrt();
          for i in 0..3 {
            o[1 + i] = (e.y[1 + i] / r) as f32;
          }
          let l = e.y[1] * e.y[6] - e.y[2] * e.y[5];
          let q = self.m.slice(0.).cov(dual::c(r), (e.y[3] / r).clamp(-0.99999, 0.99999));
          let w = self.spin;
          g = (-(q[0].re + 2. * q[1].re * w + q[2].re * w * w)).sqrt() / (e.y[4] + w * l);
        }
        o[4] = g as f32; let c = if self.m.kind < 20 { self.m.p[0] } else { 0. };
        for j in 0..e.nh {
          let h = &e.hits[j];
          let r = h.rho - c / h.rho;
          let t = &self.disc;
          let mut i = t.partition_point(|v| v[0] < r);
          i = i.clamp(1, t.len() - 1);
          let f = ((r - t[i - 1][0]) / (t[i][0] - t[i - 1][0])).clamp(0., 1.);
          let at = |q: usize| t[i - 1][q] + f * (t[i][q] - t[i - 1][q]);
          if r > t[0][0] && r < t[t.len() - 1][0] {
            o[5 + 3 * j] = r as f32;
            o[6 + 3 * j] = h.phi as f32;
            o[7 + 3 * j] = (1. / (at(2) * (h.pt + at(1) * h.l))).max(1e-3) as f32;
          }
        }
        o
    }
}
static mut IN: Vec<f64> = vec![]; static mut OUT: Vec<f32> = vec![]; static mut NOW: Option<View> = None;
#[allow(static_mut_refs)] mod door {
    use super::*;
    #[no_mangle] pub unsafe extern "C" fn room(n: usize) -> *mut f64 { IN = vec![0.; n]; IN.as_mut_ptr() }
    #[no_mangle] pub unsafe extern "C" fn at() -> *const f32 { OUT.as_ptr() }
    #[no_mangle] pub unsafe extern "C" fn size() -> usize { OUT.len() }
    // source: View::new, 50 numbers for the observer
    #[no_mangle] pub unsafe extern "C" fn view_make() -> usize { NOW = View::new(&IN); OUT = NOW.as_ref().map_or(vec![],
      |v| v.disc.iter().flat_map(|r| [r[0] as f32, r[3] as f32]).collect()); NOW.is_some() as usize }
    #[repr(i32)]
    enum RayFault { MissingView = -1, IncompleteDirection = -2 }

    fn rays(view: Option<&View>, directions: &[f64]) -> Result<Vec<f32>, RayFault> {
        let view = view.ok_or(RayFault::MissingView)?;
        let (vectors, tail) = directions.as_chunks::<3>();
        if !tail.is_empty() { return Err(RayFault::IncompleteDirection); }
        Ok(vectors.iter().flat_map(|&d| view.ray(d)).collect())
    }

    #[no_mangle] pub unsafe extern "C" fn view_rays() -> i32 {
        OUT.clear();
        match rays(NOW.as_ref(), &IN) {
            Ok(values) => { OUT = values; 0 }
            Err(fault) => fault as i32,
        }
    }
}
