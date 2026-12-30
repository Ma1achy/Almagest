struct SoilNode { low: vec4f, high: vec4f, fields: vec4f }
struct Deposits { bed: vec4f, climate: vec4f, flow: vec4f, shoreM: vec4f }
fn soilWeights(node: SoilNode) -> array<f32, 8> {
  return array<f32, 8>(node.low.x, node.low.y, node.low.z, node.low.w, node.high.x, node.high.y, node.high.z, node.high.w);
}
