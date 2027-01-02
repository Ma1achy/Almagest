// #import ../crowds/cover.wgsl
fn covered_word() -> u32 { return cover_word(corner_cover.x, corner_cover.y); }
fn covered_start(shares: u32, blade: vec2f) -> f32 { return cover_start(shares, blade, max(length(dpdx(blade)), length(dpdy(blade))), lookNow.x); }
fn covered_shows(shares: u32, blade: vec2f) -> bool { return cover_shows(shares, covered_start(shares, blade)); }
fn covered_mask(shares: u32, blade: vec2f) -> u32 { return cover_mask(shares, covered_start(shares, blade), SEEN_SAMPLES); }
