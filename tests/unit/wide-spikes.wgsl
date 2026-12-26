fn spike_bank_count(slots: u32) -> u32 {
  return 1u + ((max(slots, 1u) - 1u) >> TILE_PRIM_INDEX_BITS);
}

fn spike_payload_offset(slots: u32, idx: u32) -> u32 {
  return spike_bank_count(slots) * MAX_BRIGHT_SPIKES + idx * 4u;
}

// Each bank's atomicMax already picked the highest local index on a flux tie.
// Visit banks in ascending order, so equal flux favours the larger full index.
fn spike_winner(bucket: u32, slots: u32) -> u32 {
  var best_flux = 0u;
  var winner = 0xffffffffu;
  let banks = spike_bank_count(slots);
  for (var bank = 0u; bank < banks; bank++) {
    let key = atomicLoad(&bright_spikes[bank * MAX_BRIGHT_SPIKES + bucket]);
    let flux = key >> TILE_PRIM_INDEX_BITS;
    if (key != 0u && flux >= best_flux) {
      best_flux = flux;
      winner = (bank << TILE_PRIM_INDEX_BITS) | (key & TILE_PRIM_INDEX_MASK);
    }
  }
  return winner;
}
