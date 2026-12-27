// The shell an old nova threw off, over all that stands in it: thin gas that hides nothing. Its threads, sheets and knots are drawn by threads.wgsl into a picture of their own (src/kinds/star/corona/nova-shell.ts); w: ln2 of its unit of light, 0: nothing.
@group(0) @binding(21) var hole_seen: texture_2d<u32>;
fn nv_light(id: vec2u) -> vec3f { let g = bitcast<vec4f>(textureLoad(hole_seen, id, 0)); return select(vec3f(0.0), g.rgb * exp2(g.w), g.w > 0.5); }
