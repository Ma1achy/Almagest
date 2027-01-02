use super::*;
use crate::coast::map::{Input, Map, Swell, N};

// source: OURS, the ground under a coast as a square of nodes, the bed over still water (m) and how hard it is, 0 sand to 1 rock, one after the other in `room`
#[no_mangle]
pub extern "C" fn shore(cells: usize, half_m: f32, hs: f32, period_s: f32, way: f32, gravity: f32) -> i32 {
    request(|| {
        square(cells, N)?;
        let s = now();
        let given = &s.input;
        if given.len() != 2 * cells * cells || !(half_m > 0.0 && hs > 0.0 && period_s > 0.0 && gravity > 0.0) {
            return Err(Fault::InvalidRecord);
        }
        let at = |x: f32, y: f32, layer: usize| {
            let node = |v: f32| ((v / half_m + 1.0) * 0.5 * cells as f32 - 0.5).round().clamp(0.0, cells as f32 - 1.0) as usize;
            given[layer * cells * cells + node(y) * cells + node(x)]
        };
        let map = Map::solve(&Input {
            n: cells,
            cx: 0.0,
            cy: 0.0,
            half: half_m,
            swell: Swell { hs, period: period_s, dir: way },
            bed: &|x, y| at(x, y, 0),
            hard: &|x, y| at(x, y, 1),
            g: gravity,
        });
        s.out = map.p.d.iter().flatten().copied().collect();
        s.out.extend_from_slice(&[map.kx as f32, map.ky as f32, map.deep, map.steps as f32]);
        Ok(())
    })
}
