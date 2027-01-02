use super::*;
use crate::coast::map::{arrives, Input, Map, Swell, N};

// source: OURS, the ground under a coast as a square of nodes, the bed over still water (m) and how hard it is, 0 sand to 1 rock, one after the other in `room`, then the bed along the line on which the sea comes to the middle of its outer side, a step apart; `last_m` is left from its end to the square
#[no_mangle]
pub extern "C" fn shore(cells: usize, half_m: f32, hs: f32, period_s: f32, way: f32, gravity: f32, step_m: f32, last_m: f32) -> i32 {
    request(|| {
        square(cells, N)?;
        let s = now();
        let given = &s.input;
        if given.len() <= 2 * cells * cells || !(half_m > 0.0 && hs > 0.0 && period_s > 0.0 && gravity > 0.0) {
            return Err(Fault::InvalidRecord);
        }
        let at = |x: f32, y: f32, layer: usize| {
            let node = |v: f32| ((v / half_m + 1.0) * 0.5 * cells as f32 - 0.5).round().clamp(0.0, cells as f32 - 1.0) as usize;
            given[layer * cells * cells + node(y) * cells + node(x)]
        };
        let (ground, line) = given.split_at(2 * cells * cells);
        let depth = |bed: f32| (-bed as f64).max(0.0);
        let mut depths: Vec<f64> = line.iter().map(|bed| depth(*bed)).collect();
        depths.push(depth(ground[(cells / 2) * cells + cells - 1]));
        let mut steps = vec![step_m as f64; depths.len() - 2];
        steps.push(last_m as f64);
        let deepest = ground[..cells * cells].iter().fold(0.1f64, |most, bed| most.max(depth(*bed)));
        let edge = arrives(&Swell { hs, period: period_s, dir: way }, &depths, &steps, deepest, gravity as f64);
        let map = Map::solve(&Input {
            n: cells,
            cx: 0.0,
            cy: 0.0,
            half: half_m,
            swell: Swell { hs: edge.hs, period: period_s, dir: edge.way },
            bed: &|x, y| at(x, y, 0),
            hard: &|x, y| at(x, y, 1),
            g: gravity,
        });
        s.out = map.p.d.iter().flatten().copied().collect();
        s.out.extend_from_slice(&[edge.hs, edge.seconds as f32]);
        Ok(())
    })
}
