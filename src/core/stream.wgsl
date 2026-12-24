// A seed for each use of a seed: stream.ts explains it and has the same bits. A stream's number is a constant with its name behind it, which a test checks:
//   const STREAM_STAR_LANES = 0x00000000u; // stream star.lanes
fn stream_stir(x: u32) -> u32 {
  var h = x;
  h = (h ^ (h >> 16u)) * 0x21f0aaadu;
  h = (h ^ (h >> 15u)) * 0x735a2d97u;
  return h ^ (h >> 15u);
}
fn stream(seed: u32, id: u32, index: u32) -> u32 {
  return stream_stir(stream_stir(stream_stir(seed) + id) + index);
}
