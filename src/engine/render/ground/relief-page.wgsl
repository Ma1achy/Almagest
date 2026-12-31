struct ReliefPage {
  bounds: vec4f,
  blocks: array<vec4f, RELIEF_BLOCKS>,
  offsetsM: array<f32, RELIEF_NODES>,
  soils: array<u32, RELIEF_NODES>,
  fields: array<u32, RELIEF_FIELDS>,
  heat: array<u32, RELIEF_HEAT>,
  tone: array<u32, RELIEF_HEAT>,
}
@group(0) @binding(10) var<storage, read> reliefPages: array<ReliefPage>;
