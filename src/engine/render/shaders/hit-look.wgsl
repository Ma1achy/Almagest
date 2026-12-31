fn hitAt(at: u32) -> PictureHit { return lookHit(hits[at]); }
fn putHit(at: u32, hit: PictureHit) { hits[at] = hitLook(hit); }
