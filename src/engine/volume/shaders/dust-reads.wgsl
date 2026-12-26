// How many times the dust of one step of a march is read: the one rule for every march (dv_reads, ks_walk_n).
// Light varies slowly along a ray, dust fast. One read a step (up to 190 pc) draws strands of a few parsecs as noise and lets too
// much light through. A read can change the picture by about k dtau e^(-k tau), so there is one for each `share` of it.
//   shows: k dtau e^(-k tau) of the step in the band it shows most in, from the dust WITHOUT its noise: a smooth measure of the
//          place, or the count jumps with the frame's jitter and a patch of the picture flickers
//   apart: the step's length in pixel widths; reads nearer than that see the same dust
//   share: > 0 as above; < 0: `most` reads wherever the step shows more than that, else one
// A power of two keeps the reads in place while the camera moves slowly.
fn dust_reads(shows: f32, apart: f32, share: f32, most: f32) -> u32 {
  if (!(most > 1.0)) { return 1u; }
  let n = select(shows / max(share, 1e-6), select(1.0, most, shows >= -share), share < 0.0);
  return u32(exp2(round(log2(clamp(min(n, apart), 1.0, most)))));
}
