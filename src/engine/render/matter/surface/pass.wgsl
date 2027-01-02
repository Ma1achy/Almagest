@fragment fn surfacePixel(p: SurfaceVertex) -> @location(0) vec4f {
  let fp = surfacePixelSizeM(dpdx(p.offsetM), dpdy(p.offsetM));
  // #place sky
  let sample = sampleVertex(p, NO_ROW, fp);
  let light = throughAir * (sample.direct + sample.scattered + sample.glow) + fromAir;
  return vec4f(exposed(sample, light), 1.0 - transmission);
}
