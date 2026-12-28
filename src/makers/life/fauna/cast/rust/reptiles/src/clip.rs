use crate::{kit::Beast, vector::*};
pub struct Leap {
    pub angle: f32,
    pub speed: f32,
    pub push: f32,
    pub wait: f32,
}
impl Leap {
    pub fn new(b: &Beast) -> Leap {
        let c = |e: f32| crate::frog::chain(b, e)[3];
        let way = (c(1.0) - c(0.0)).len() * 1e-3;
        let speed = 1.75;
        Leap { angle: 40.0, speed, push: 2.0 * way / speed, wait: 0.12 }
    }
    pub fn air(&self) -> f32 {
        2.0 * self.speed * self.angle.to_radians().sin() / 9.81
    }

    pub fn at(&self, b: &Beast, t: f32, floor: f32) -> crate::frog::Hold {
        let start = V(-0.5e3 * self.speed * self.angle.to_radians().cos() * self.air() - 30.0, 0.0, floor + 17.0);
        let c = |e: f32| {
            let v = crate::frog::chain(b, e)[3];
            V(v.0, 0.0, v.2)
        };
        let turn = |v: V, a: f32| {
            let (s, c) = a.to_radians().sin_cos();
            V(v.0 * c - v.2 * s, v.1, v.0 * s + v.2 * c)
        };
        let base =
            crate::frog::Hold { at: start, tilt: 1.0, head: (0.0, 7.0), ext: [0.0; 2], arms: [0.0; 2], free: false, turn: 0.0 };
        let up = 34.0;
        let foot = start + turn(c(0.0), 1.0);
        let t = t - self.wait;
        if t <= 0.0 {
            return base;
        }
        if t < self.push {
            let x = t / self.push;
            let e = x * x;
            let tilt = 1.0 + (up - 1.0) * smooth(0.0, 0.55, x);
            let at = foot - turn(c(e), tilt);
            return crate::frog::Hold {
                at: V(at.0, 0.0, at.2.max(start.2 - 2.0)),
                tilt,
                ext: [e; 2],
                arms: [smooth(0.15, 0.8, x); 2],
                head: (0.0, -8.0 * x),
                free: x > 0.08,
                ..base
            };
        }
        let off = foot - turn(c(1.0), up);
        let v = V(self.speed * 1e3 * self.angle.to_radians().cos(), 0.0, self.speed * 1e3 * self.angle.to_radians().sin());
        let s = t - self.push;
        let land_z = floor + 24.0;
        let drop = 2.0 * 9810.0 * (off.2 - land_z) + v.2 * v.2;
        let fly = (v.2 + drop.max(0.0).sqrt()) / 9810.0;
        if s < fly {
            let x = s / fly;
            let fold = smooth(0.40, 0.95, x);
            return crate::frog::Hold {
                at: off + v * s - V(0.0, 0.0, 4905.0 * s * s),
                tilt: up - (up + 24.0) * smooth(0.15, 0.95, x),
                ext: [1.0 - 0.72 * fold; 2],
                arms: [1.0 + smooth(0.35, 0.8, x); 2],
                head: (0.0, -8.0 + 18.0 * smooth(0.3, 0.9, x)),
                free: true,
                ..base
            };
        }
        let e = s - fly;
        let q = off + v * fly - V(0.0, 0.0, 4905.0 * fly * fly);
        let k = 1.0 - (-e / 0.045).exp();
        let slide = v.0 * 0.018 * k;
        let settle = smooth(0.0, 0.13, e);
        crate::frog::Hold {
            at: V(q.0 + slide, 0.0, land_z + (floor + 17.0 - land_z) * settle - 7.0 * (3.14159 * (e / 0.16).min(1.0)).sin()),
            tilt: -24.0 + 25.0 * settle,
            ext: [0.28 * (1.0 - settle); 2],
            arms: [2.0 * (1.0 - smooth(0.0, 0.07, e)); 2],
            head: (0.0, 10.0 - 3.0 * settle),
            free: e < 0.05,
            ..base
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_leap_has_no_break_and_falls_freely() {
        let b = Beast::grow("common-frog", 2.0, 1);
        let l = Leap::new(&b);
        let dt = 0.001;
        let mut last = l.at(&b, 0.0, 0.0).at;
        let mut most = 0.0f32;
        for i in 1..700 {
            let q = l.at(&b, i as f32 * dt, 0.0).at;
            most = most.max((q - last).len());
            last = q;
        }
        assert!(most < 4.5, "trunk jumps {most} mm in a millisecond");
        let t0 = l.wait + l.push + 0.02;
        let z = |t: f32| l.at(&b, t, 0.0).at.2;
        let g = (z(t0 + 0.04) - 2.0 * z(t0 + 0.02) + z(t0)) / (0.02 * 0.02);
        assert!((g + 9810.0).abs() < 300.0, "{g}");
    }
}
