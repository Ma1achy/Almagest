use crate::vector::V;

#[derive(Clone, Copy, Debug)]
pub struct Anatomy {
    pub thigh: [(V, V); 3],
    pub bridge: bool,
    pub nose: V,
    pub eye_patch: f32,
    pub muzzle_patch: (f32, f32),
}

pub const DEER: Anatomy = Anatomy {
    thigh: [
        (V(-0.715, 0.100, 0.550), V(0.028, 0.058, 0.036)),
        (V(-0.775, 0.079, 0.505), V(0.040, 0.034, 0.040)),
        (V(-0.800, 0.079, 0.490), V(0.025, 0.025, 0.026)),
    ],
    bridge: true,
    nose: V(0.0150, 0.0106, 0.0130),
    eye_patch: 0.88,
    muzzle_patch: (0.247, 0.258),
};
