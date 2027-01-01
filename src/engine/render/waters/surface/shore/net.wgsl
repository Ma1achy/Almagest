// source: makers/land/waters/shore/net.ts, which share of the foam goes before this place does; its coarser levels tend to one half, so there a share that is left shows as that much grey
@group(0) @binding(11) var shoreNets: texture_2d<f32>;
fn shore_net(atM: vec2f, lod: f32) -> f32 { return textureSampleLevel(shoreNets, grainSampler, atM / NET_M, lod).x; }
