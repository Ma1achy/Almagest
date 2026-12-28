#[derive(Clone, Debug)]
pub struct Drift {
    pub many: f32,
    pub lens: f32,
    pub focus: f32,
    pub sparks: f32,
    pub spark: f32,
    pub air: f32,
}
impl Default for Drift {
    fn default() -> Self {
        Drift { many: 2500.0, lens: 0.0022, focus: 1.6, sparks: 0.0, spark: 0.0, air: 0.0 }
    }
}
