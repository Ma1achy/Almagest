/** A constant dust_anchor for test hosts (physics/dust/anchor.ts rows). */
export function anchorWgsl(rows: Float32Array): string {
  const u = new Uint32Array(rows.buffer, rows.byteOffset, rows.length);
  const v = Array.from({ length: rows.length / 4 }, (_, i) => `vec4u(${[...u.subarray(4 * i, 4 * i + 4)].map(x => `${x}u`).join(', ')})`);
  return `const dust_anchor_rows = array<vec4u, ${v.length}>(${v.join(', ')});
fn dust_anchor(i: u32) -> vec4f { return bitcast<vec4f>(dust_anchor_rows[i]); }`;
}
