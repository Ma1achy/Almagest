use super::{bell, NODE};
use crate::{globe::Struct, grid::{dot, len, sub, V}, math::{cos, exp}, plates::f3};

pub(super) struct VentHeat {
    axis: V,
    limit: f32,
    reach_km: f32,
    strength: f32,
}

pub(super) fn active(surface: &Struct, radius_km: f64, heat: f32) -> Vec<VentHeat> {
    let mut vents = Vec::new();
    for vent in &surface.vents {
        if vent.kind == 3 {
            continue;
        }
        let live = exp(-vent.age / 2.0);
        if live < 0.01 {
            continue;
        }
        let (radius_m, _) = surface.vent_size(vent);
        let reach_km = (radius_m * 1e-3).max(30.0);
        vents.push(VentHeat {
            axis: f3(vent.d),
            limit: cos(((reach_km * 3.0) as f64 / radius_km).min(3.1)) as f32,
            reach_km,
            strength: 0.25 * heat.max(0.2) * live,
        });
    }
    vents
}

struct Bounds {
    low: V,
    high: V,
}

impl Bounds {
    fn of(directions: &[V]) -> Self {
        let mut low = directions[0];
        let mut high = low;
        for d in &directions[1..] {
            for k in 0..3 {
                low[k] = low[k].min(d[k]);
                high[k] = high[k].max(d[k]);
            }
        }
        Self { low, high }
    }

    fn reaches(&self, vent: &VentHeat) -> bool {
        let corner = std::array::from_fn(|k| if vent.axis[k] < 0.0 { self.low[k] } else { self.high[k] });
        dot(corner, vent.axis) > vent.limit
    }
}

pub(super) fn warm(vents: &[VentHeat], directions: &[V], nodes: &mut [f32], radius_km: f32) {
    if vents.is_empty() {
        return;
    }
    let bounds = Bounds::of(directions);
    // source: Node WASM A2 output profile, eight spans of the 129-node row
    const SPANS: usize = 8;
    let width = directions.len().div_ceil(SPANS);
    let spans: [_; SPANS] = std::array::from_fn(|i| {
        let start = (i * width).min(directions.len());
        let end = (start + width).min(directions.len());
        let part = &directions[start..end];
        (start, part, (!part.is_empty()).then(|| Bounds::of(part)))
    });
    for vent in vents {
        if !bounds.reaches(vent) {
            continue;
        }
        for (start, part, span) in &spans {
            if !span.as_ref().is_some_and(|span| span.reaches(vent)) {
                continue;
            }
            for (i, &d) in part.iter().enumerate() {
                if dot(d, vent.axis) > vent.limit {
                    let distance_km = len(sub(d, vent.axis)) * radius_km;
                    nodes[(start + i) * NODE + 9] += vent.strength * bell(distance_km / vent.reach_km);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::crust::node;

    #[test]
    fn skip_distant_rows_without_losing_a_node_on_any_face() {
        let n = 12;
        let w = n + 1;
        let mut skipped = 0;
        for row in 0..6 * w {
            let directions: Vec<_> = (row * w..(row + 1) * w).map(|i| node(n, i)).collect();
            let bounds = Bounds::of(&directions);
            for axis in directions.iter().copied().chain(directions.iter().map(|d| d.map(|a| -a))) {
                let mut vent = VentHeat { axis, limit: 0.99, reach_km: 1.0, strength: 1.0 };
                if !bounds.reaches(&vent) {
                    skipped += 1;
                    assert!(directions.iter().all(|&d| dot(d, axis) <= vent.limit));
                }
                let nearest = directions.iter().map(|&d| dot(d, axis)).fold(f32::NEG_INFINITY, f32::max);
                vent.limit = nearest.next_down();
                assert!(bounds.reaches(&vent), "Include every node strictly inside the vent radius");
            }
        }
        assert!(skipped > 0, "Skip rows outside the vent radius");
    }

    #[test]
    fn heat_reaches_only_nodes_inside_the_cap_in_vent_order() {
        let directions = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [-1.0, 0.0, 0.0]];
        let vents = [1.0, f32::EPSILON / 2.0, f32::EPSILON / 2.0].map(|strength| VentHeat {
            axis: directions[0], limit: 0.0, reach_km: 1.0, strength,
        });
        let mut nodes = [0.0; 3 * NODE];
        warm(&vents, &directions, &mut nodes, 1.0);
        let mut expected = [0.0; 3 * NODE];
        expected[9] = 1.0;
        assert_eq!(nodes, expected);
    }

    #[test]
    fn charter_heat_keeps_every_span_boundary_and_the_short_tail() {
        let directions: Vec<_> = (0..129).map(|i| node(128, i)).collect();
        let vents: Vec<_> = directions.iter().map(|&axis| VentHeat {
            axis, limit: dot(axis, axis).next_down(), reach_km: 1.0, strength: 1.0,
        }).collect();
        let mut row = vec![0.0; directions.len() * NODE];
        warm(&vents, &directions, &mut row, 1.0);
        assert!(row.chunks_exact(NODE).all(|node| node[9] == 1.0));
    }
}
