// source: covered.wgsl, the same for a kind none of whose parts covers only a share of its place
fn covered_word() -> u32 { return 0u; }
fn covered_shows(shares: u32, blade: vec2f) -> bool { return true; }
fn covered_mask(shares: u32, blade: vec2f) -> u32 { return 0xffffffffu; }
