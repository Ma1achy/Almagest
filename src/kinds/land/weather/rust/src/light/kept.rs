use crate::{air::{Air, V}, base::B, field::{haze::Haze, Sky}};

const HEAD: usize = 16;

fn head(air: &Air) -> [usize; 7] {
    [air.tz, air.tm, air.zn.len(), air.ax.len(), air.nc, air.scat.len(), air.sweeps]
}

pub fn keep(sky: &Sky) -> Option<Vec<f32>> {
    let (solved, bare) = (sky.solved.as_ref()?, sky.bare.as_ref()?);
    let mut out: Vec<f32> = head(solved).iter().map(|&n| n as f32).collect();
    out.push(solved.residual as f32);
    out.extend(sky.haze.tables.iter().map(|t| t.len() as f32));
    out.resize(HEAD, 0.);
    let mut rows = |all: &[V]| all.iter().for_each(|v| out.extend_from_slice(v));
    for table in [&solved.tsun, &solved.tglow, &solved.gd, &solved.a, &bare.tsun] {
        rows(table);
    }
    rows(&[sky.haze.fbar]);
    sky.haze.tables.iter().for_each(|t| rows(t));
    out.extend_from_slice(&solved.emin);
    out.extend_from_slice(&bare.emin);
    Some(out)
}

pub struct Kept {
    pub bare_sun: Vec<V>,
    pub bare_emin: Vec<f32>,
    pub haze: Haze,
}

pub fn restore(air: &mut Air, words: &[f32]) -> Option<Kept> {
    let given = words.get(..HEAD)?;
    let want = head(air);
    if want[..6].iter().zip(given).any(|(n, w)| *n as f32 != *w) || want[5] > HEAD - 8 {
        return None;
    }
    let hazes: Vec<usize> = given[8..8 + want[5]].iter().map(|w| *w as usize).collect();
    let [tz, tm, zn, ax, nc, ..] = want;
    let sun = tz * tm;
    let rows = 3 * sun + ax + zn * ax * nc + 1 + hazes.iter().sum::<usize>();
    if words.len() != HEAD + 4 * rows + 2 * tz {
        return None;
    }
    let mut rest = &words[HEAD..];
    let mut take = |n: usize| -> Vec<B> {
        let (now, then) = rest.split_at(4 * n);
        rest = then;
        now.chunks_exact(4).map(|c| [c[0], c[1], c[2], c[3]]).collect()
    };
    air.tsun = take(sun);
    air.tglow = take(sun);
    air.gd = take(ax);
    air.a = take(zn * ax * nc);
    let bare_sun = take(sun);
    let fbar = take(1)[0];
    let tables = hazes.iter().map(|&n| take(n)).collect();
    air.emin = rest[..tz].to_vec();
    air.sweeps = given[6] as usize;
    air.residual = given[7] as f64;
    Some(Kept { bare_sun, bare_emin: rest[tz..].to_vec(), haze: Haze { tables, fbar } })
}
