// source: src/makers/life/fauna/cast/rust/body/src/skin.rs, tighten
use crate::skin::REC;

const TURNS: usize = 80;
const MANY: f32 = 6000.0;
// source: Young 1954, Trans. AMS 76:92: with steps near twice the full one the reach of a pull grows with the turns and not with their root
const HASTE: f32 = 1.7;
// source: Taubin 1995, SIGGRAPH 95, 351: a step in and a longer step out smooth a surface without shrinking it
const FAIR: [f32; 2] = [0.5, -0.53];
const FAIR_TURNS: usize = 20;
const EVEN_TURNS: usize = 6;
// source: ESTIMATE, an evened hide stays within a quarter of its room of the taut one
const GIVE: f32 = 0.25;

pub fn drape(pts: &mut [f32], tri: &[u32], slack: &[f32]) {
    let whole = |i: usize| pts[i * REC..i * REC + 6].iter().all(|v| v.is_finite());
    let slack: Vec<f32> = slack.iter().enumerate().map(|(i, &s)| if s.is_finite() && whole(i) { s } else { 0.0 }).collect();
    if slack.iter().all(|&s| s <= 0.0) {
        return;
    }
    let n = slack.len();
    let mut start = vec![0u32; n + 1];
    for &i in tri {
        start[i as usize + 1] += 2;
    }
    for i in 0..n {
        start[i + 1] += start[i];
    }
    let (mut ring, mut fill) = (vec![0u32; 2 * tri.len()], start.clone());
    for t in tri.chunks_exact(3) {
        for k in 0..3 {
            let f = &mut fill[t[k] as usize];
            ring[*f as usize] = t[(k + 1) % 3];
            ring[*f as usize + 1] = t[(k + 2) % 3];
            *f += 2;
        }
    }
    let first: Vec<[f32; 3]> = (0..n).map(|i| [0, 1, 2].map(|k| pts[i * REC + 3 + k])).collect();
    let mut normal = first.clone();
    for _ in 0..EVEN_TURNS {
        normal = (0..n).map(|i| {
            let mut sum = normal[i];
            for &j in &ring[start[i] as usize..start[i + 1] as usize] {
                if normal[j as usize].iter().all(|v| v.is_finite()) {
                    for k in 0..3 {
                        sum[k] += normal[j as usize][k];
                    }
                }
            }
            let long = sum.iter().map(|v| v * v).sum::<f32>().sqrt();
            if long > 1e-6 { sum.map(|v| v / long) } else { first[i] }
        }).collect();
    }
    let rest: Vec<[f32; 3]> = (0..n).map(|i| [0, 1, 2].map(|k| pts[i * REC + k])).collect();
    let (mut at, mut rise) = (rest.clone(), vec![0f32; n]);
    let pull = |at: &[[f32; 3]], i: usize| {
        let round = &ring[start[i] as usize..start[i + 1] as usize];
        // source: Fujiwara 1995, Proc. AMS 123, 2585: neighbours at unlike distances pull by the inverse of the distance, or a change of spacing shows as relief
        let (mut by, mut all) = (0.0, 0.0);
        for &j in round {
            let q = [0, 1, 2].map(|k| at[j as usize][k] - at[i][k]);
            let w = 1.0 / (q[0] * q[0] + q[1] * q[1] + q[2] * q[2]).max(1e-12);
            by += w * (q[0] * normal[i][0] + q[1] * normal[i][1] + q[2] * normal[i][2]);
            all += w;
        }
        let by: f32 = by / f32::max(all, 1e-12);
        if by.is_finite() { by } else { 0.0 }
    };
    let lifted = |i: usize, by: f32| [0, 1, 2].map(|k| rest[i][k] + normal[i][k] * by);
    // source: ESTIMATE, as many turns as the finer net has more points along a line, so that a fine skin and a rough one are drawn equally taut
    let turns = (TURNS as f32 * (n as f32 / MANY).sqrt().max(1.0)) as usize;
    for _ in 0..turns {
        for i in 0..n {
            if slack[i] > 0.0 {
                rise[i] = (rise[i] + HASTE * pull(&at, i)).clamp(0.0, slack[i]);
                at[i] = lifted(i, rise[i]);
            }
        }
    }
    let taut = rise.clone();
    for _ in 0..FAIR_TURNS {
        for by in FAIR {
            let to: Vec<f32> = (0..n).map(|i| if slack[i] > 0.0 { (rise[i] + by * pull(&at, i)).clamp(taut[i] - GIVE * slack[i], (taut[i] + GIVE * slack[i]).min(slack[i])) } else { 0.0 }).collect();
            rise = to;
            for i in 0..n {
                at[i] = lifted(i, rise[i]);
            }
        }
    }
    let now = facing(&at, tri);
    for i in (0..n).filter(|&i| slack[i] > 0.0) {
        for k in 0..3 {
            pts[i * REC + k] = at[i][k];
            pts[i * REC + 3 + k] = now[i][k];
        }
    }
}

fn facing(at: &[[f32; 3]], tri: &[u32]) -> Vec<[f32; 3]> {
    let mut sum = vec![[0f32; 3]; at.len()];
    for t in tri.chunks_exact(3) {
        let [a, b, c] = [0, 1, 2].map(|k| at[t[k] as usize]);
        let (u, v) = ([0, 1, 2].map(|k| b[k] - a[k]), [0, 1, 2].map(|k| c[k] - a[k]));
        let cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        for &i in t {
            for k in 0..3 {
                sum[i as usize][k] += cross[k];
            }
        }
    }
    for s in &mut sum {
        let long = s.iter().map(|v| v * v).sum::<f32>().sqrt().max(1e-20);
        *s = s.map(|v| v / long);
    }
    sum
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sheet(slack: f32) -> Vec<f32> {
        const N: usize = 21;
        let (mut pts, mut tri) = (vec![0f32; N * N * REC], vec![]);
        for x in 0..N {
            for y in 0..N {
                let o = (x * N + y) * REC;
                let deep = if (8..=12).contains(&x) { -0.02 } else { 0.0 };
                pts[o..o + 6].copy_from_slice(&[x as f32 * 0.01, y as f32 * 0.01, deep, 0.0, 0.0, 1.0]);
                if x + 1 < N && y + 1 < N {
                    let i = (x * N + y) as u32;
                    tri.extend([i, i + N as u32, i + N as u32 + 1, i, i + N as u32 + 1, i + 1]);
                }
            }
        }
        drape(&mut pts, &tri, &vec![slack; N * N]);
        (0..N).map(|x| pts[(x * N + 10) * REC + 2]).collect()
    }

    #[test]
    fn spans_a_groove_within_its_slack_and_sinks_into_flesh_by_a_quarter_of_it_at_most() {
        let (taut, little, none) = (sheet(0.03), sheet(0.005), sheet(0.0));
        assert!(taut[10] > -0.002, "{}", taut[10]);
        assert!(little[10] > none[10] + 0.0025, "{}", little[10]);
        assert_eq!(none[10], -0.02);
        assert!(little.iter().zip(&none).all(|(z, flat)| *z >= flat - 0.00126 && *z <= flat + 0.00501));
    }
}
