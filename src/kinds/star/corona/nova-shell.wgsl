@group(0) @binding(21) var hole_seen: texture_2d<u32>;
fn nv_light(id: vec2u) -> vec3f { let g = bitcast<vec4f>(textureLoad(hole_seen, id, 0)); return select(vec3f(0.0), g.rgb * exp2(g.w), g.w > 0.5); }
