struct Reading { size: vec2f, pointer: vec2f, channel: vec4f }
@group(0) @binding(5) var<uniform> reading: Reading;
@fragment fn readSurface(p: SurfaceVertex) -> @location(0) vec4f {
  let channel = u32(reading.channel.x);
  let fp = surfacePixelSizeM(dpdx(p.offsetM), dpdy(p.offsetM));
  return materialReading(sampleVertex(p, channel, fp), channel);
}
