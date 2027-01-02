use super::Crust;

fn vote(cr: &Crust, k: &[usize; 20], w: &[f32; 20]) -> u16 {
    let mut v = [(0u16, 0f32); 8];
    for q in 0..20 {
        let o = cr.owner[k[q]];
        for z in v.iter_mut() {
            if z.1 == 0.0 || z.0 == o {
                z.0 = o;
                z.1 += w[q];
                break;
            }
        }
    }
    v.iter()
        .fold((0, -1.0), |b, z| if z.1 > b.1 { *z } else { b })
        .0
}

pub(super) fn sample(cr: &Crust, k: &[usize; 20], w: &[f32; 20]) -> (u16, f32, f32, f32, f32, u16) {
    let first = cr.owner[k[0]];
    let uniform = k.iter().all(|&i| cr.owner[i] == first);
    let o = if uniform { first } else { vote(cr, k, w) };
    let mut simple = uniform;
    let (mut t, mut s, mut b, mut wt, mut age) = (0.0, 0.0, 0.0, 0.0, 0.0);
    let mut thick = false;
    for q in 0..20 {
        let z = &cr.cell[k[q]];
        let u = w[q] * if cr.owner[k[q]] == o { 1.0 } else { 0.25 };
        t += u * z.thick;
        s += u * z.strain;
        b += u * (cr.now - z.built);
        wt += u;
        age += w[q] * (cr.now - z.born);
        simple &= z.mate == o;
        thick |= z.thick > 9.0;
    }
    t /= wt;
    let (ag, mate) = if simple && (!thick || t >= 9.0) {
        (age / wt, o)
    } else {
        let (mut ag, mut aw, mut mate) = (0.0, 0.0, o);
        for q in 0..20 {
            let z = cr.cell[k[q]];
            if z.thick > 9.0 && t < 9.0 {
                continue;
            }
            let sg = if cr.owner[k[q]] == o {
                1.0
            } else if z.mate == o {
                mate = cr.owner[k[q]];
                -1.0
            } else {
                continue;
            };
            ag += w[q] * sg * (cr.now - z.born);
            aw += w[q];
            if sg > 0.0 && z.mate != o && w[q] > 0.04 {
                mate = z.mate
            }
        }
        (if aw > 0.0 { ag / aw } else { 60.0 }, mate)
    };
    (o, t, s / wt, b / wt, ag, mate)
}

#[test]
fn charter_sampling_keeps_weight_rounding_inside_a_plate() {
    let record = crate::record::world("terra").expect("terra supplies mobile plates");
    let mut crust = crate::plates::run(&record, 8);
    crust.owner.fill(0);
    for z in &mut crust.cell {
        z.mate = 0;
        z.thick = 35.0;
        z.born = -30.0;
    }
    let k = std::array::from_fn(|i| i);
    let weights = [0.05; 20];
    let (_, t, _, _, age, _) = sample(&crust, &k, &weights);
    assert_ne!(t, 35.0);
    assert_ne!(age, crust.now + 30.0);
    crust.cell[0].mate = 1;
    let (_, mixed, _, _, mixed_age, mate) = sample(&crust, &k, &weights);
    assert_eq!((t, age), (mixed, mixed_age));
    assert_eq!(mate, 1);
}
