/** A constant dust_anchor for test hosts (makers/galaxy/physics/dust/anchor.ts rows). Biased cells are finite floats, so decimals carry their bits. */
export function anchorWgsl(rows: Float32Array): string {
  const v = Array.from({ length: rows.length / 4 }, (_, i) =>
    `vec4f(${[...rows.subarray(4 * i, 4 * i + 4)].map(x => x.toExponential(9)).join(', ')})`);
  return `const dust_anchor_rows = array<vec4f, ${v.length}>(${v.join(', ')});
fn dust_anchor(i: u32) -> vec4f { return dust_anchor_rows[i]; }`;
}
