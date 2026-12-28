use crate::{flesh::{step_of, Sec}, m::{sat, V}};

#[derive(Clone, Debug)]
struct Segment {
    start: V,
    edge: V,
    length_squared: f32,
}

#[derive(Clone, Debug, Default)]
pub(crate) struct Axis {
    segments: Box<[Segment]>,
    width_squared: f32,
}

impl Axis {
    pub fn new(sections: &[Sec]) -> Self {
        let step = step_of(sections);
        let segments = sections.windows(2).map(|pair| {
            let start = pair[0].c;
            let edge = pair[1].c - start;
            Segment { start, edge, length_squared: edge.dot(edge).max(1e-12) }
        }).collect();
        Self { segments, width_squared: 1.1 * step * step }
    }

    pub fn along(&self, point: V) -> f32 {
        let mut projections = [(0f32, 0f32); 160];
        let used = &mut projections[..self.segments.len()];
        let mut best = f32::MAX;
        for (i, (line, projection)) in self.segments.iter().zip(used.iter_mut()).enumerate() {
            let offset = point - line.start;
            let t = sat(offset.dot(line.edge) / line.length_squared);
            let delta = offset - line.edge * t;
            let squared = delta.dot(delta);
            *projection = (squared, i as f32 + t);
            if squared < best {
                best = squared;
            }
        }
        let scale = 1.0 / (self.width_squared + 0.025 * best);
        let (mut weighted, mut total) = (0f32, 0f32);
        for &(squared, along) in used.iter() {
            let gap = (squared - best) * scale;
            if gap < 7.0 {
                let weight = 1.0 - gap * (1.0 / 7.0);
                let weight = weight * weight;
                let weight = weight * weight;
                let weight = weight * weight;
                weighted += weight * along;
                total += weight;
            }
        }
        weighted / total
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fitted_segments_keep_the_same_positions_on_folds_and_coincident_sections() {
        let mut body = crate::Body::grow(
            "body test cell=.02\nbone root - from=0,0,0 len=.5 dir=0 r=.14\n",
            &|_| String::new(),
            Default::default(),
        );
        let tube = body.parts.pop().unwrap().tube(&body.bones, &body.bones.rest(), 0, 0.0, &[]);
        assert_eq!(tube.axis.segments.len(), tube.sec.len() - 1);
        let mut hash = 0u64;
        for count in 2..=161 {
            let sections: Vec<_> = (0..count).map(|i| {
                let j = i / 2;
                Sec { c: V((j % 7) as f32, (j % 3) as f32, (j % 11) as f32), ..tube.sec[0] }
            }).collect();
            let axis = Axis::new(&sections);
            for k in 0..37 {
                let along = axis.along(V(k as f32 / 4.0, 0.5, 1.5));
                hash = hash.rotate_left(9) ^ u64::from(along.to_bits());
            }
        }
        // source: Tube::dist at 0a4b3dc15, all 160 supported segment counts.
        assert_eq!(hash, 10504831160591240603);
    }
}
