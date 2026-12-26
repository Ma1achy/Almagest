// The picture of the threads as whole numbers: the body trace has one place left for a texture, and that one is of whole numbers (kinds/black-hole/shaders/look.wgsl).
@group(0) @binding(0) var drawn: texture_2d<f32>;
@group(0) @binding(1) var kept: texture_storage_2d<rgba32uint, write>;
@compute @workgroup_size(8, 8) fn keep(@builtin(global_invocation_id) id: vec3u) { if (all(id.xy < textureDimensions(kept))) { textureStore(kept, id.xy, bitcast<vec4u>(textureLoad(drawn, id.xy, 0))); } }
