fn tile_slot(thread: u32, cull: bool) -> u32 {
  let header = arrayLength(&lod_weights) - 3u;
  let prefix = select(0u, u32(lod_weights[header]), cull);
  let points = u32(lod_weights[header + 1u]);
  let suffix = u32(lod_weights[header + 2u]);
  if (prefix > 0u) {
    if (thread < prefix) { return thread; }
    return suffix + thread - prefix;
  }
  if (thread < points) { return u32(lod_weights[header - points + thread]); }
  return suffix + thread - points;
}
