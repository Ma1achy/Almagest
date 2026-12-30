use super::{Scat, V, NL};

// source: Joseph, Wiscombe & Weinman (1976), delta-Eddington. Unit vertical extinction depth marks a thick column.
pub(super) fn scale_peak(s: &mut Scat, chi: &mut [V], order: usize, delta: f32, top_m: f32, aerosol: bool) {
    // source: Air::at, profile linear in sqrt(z/top). Integral of each segment with dz = 2 top u du.
    let steps = (s.prof.len() - 1) as f32;
    let column_m = if aerosol {
        s.prof.windows(2).enumerate().map(|(i, pair)| {
            (i as f32 + 1. / 3.) * pair[0] + (i as f32 + 2. / 3.) * pair[1]
        }).sum::<f32>() * top_m / (steps * steps)
    } else {
        0.
    };
    for q in 0..NL {
        let thick = column_m * (s.sca[q] + s.abs[q]) >= 1.;
        let d = if thick {
            crate::phase::forward_fraction(chi[1][q].clamp(-0.5, 0.9))
        } else {
            delta * chi[order + 1][q].clamp(0., 0.95)
        };
        s.eddington[q] = thick;
        s.peak[q] = s.sca[q] * d;
        s.sca[q] *= 1. - d;
        for moment in chi.iter_mut().take(order + 1) {
            moment[q] = (moment[q] - d) / (1. - d);
        }
        if thick {
            // source: Henyey & Greenstein 1941, residual angular distribution with the transported first moment.
            let g = chi[1][q];
            for (l, moment) in chi.iter_mut().enumerate().take(order + 1).skip(2) {
                moment[q] = g.powi(l as i32);
            }
            let last = (s.phase.len() - 1) as f32;
            for (i, p) in s.phase.iter_mut().enumerate() {
                p[q] = crate::phase::hg_at(g, (std::f32::consts::PI * (i as f32 / last).powi(2)).cos());
            }
        } else {
            for p in s.phase.iter_mut() {
                p[q] /= 1. - d;
            }
        }
    }
}

impl Scat {
    pub fn use_residual(&mut self, solved: &Self) {
        for band in 0..NL {
            if solved.eddington[band] {
                self.sca[band] = solved.sca[band];
                for (sample, residual) in self.phase.iter_mut().zip(&solved.phase) {
                    sample[band] = residual[band];
                }
            }
        }
    }
}

#[test]
fn thick_aerosol_preserves_absorption_and_transport_without_rescaling_thin_bands() {
    let mut s = Scat {
        prof: vec![1., 1.], sca: [0.8, 0.4, 0.8, 0.8], abs: [0.2; NL],
        phase: vec![[1.; NL]; 2], chi: vec![], peak: [0.; NL], eddington: [false; NL],
    };
    let mut direct = Scat {
        prof: s.prof.clone(), sca: s.sca, abs: s.abs, phase: s.phase.clone(),
        chi: vec![], peak: [0.; NL], eddington: [false; NL],
    };
    let mut chi = [[1.; NL], [0.75; NL], [0.5; NL], [0.25; NL]];
    scale_peak(&mut s, &mut chi, 2, 1., 1., true);
    direct.use_residual(&s);
    assert_eq!(direct.sca[1], 0.4);
    assert_eq!(direct.phase[0][1], 1.);
    assert_eq!(direct.phase[0][0], s.phase[0][0]);
    assert!((direct.sca[0] * (1. - chi[1][0]) - 0.2).abs() < 1e-6);
    assert!((direct.sca[0] + direct.abs[0] + s.peak[0] - 1.).abs() < 1e-6);
    assert_eq!(s.eddington, [true, false, true, true]);
    assert!((s.sca[0] - 0.35).abs() < 1e-6);
    assert!((s.sca[1] - 0.3).abs() < 1e-6);
    assert!((s.sca[0] + s.abs[0] + s.peak[0] - 1.).abs() < 1e-6);
    assert!((s.sca[0] * (1. - chi[1][0]) - 0.2).abs() < 1e-6);
}
