// Test-only deterministic reference. Distances and coefficients are in pc
// and inverse pc. The sampler must evaluate physical fields at the fixed
// beam footprint, independently of the quadrature step.
export type Bands = readonly [number, number, number];
type Point = readonly [number, number, number];
export type Medium = { extinction: Bands; emission: Bands };
export type Event = { pc: number; tau: Bands; emission: Bands };

/** Integrate from the observer to the far endpoint. Split exactly at events.
 * At a tie all point sources see the same foreground, then the screens apply.
 * No early termination, opacity-dependent steps or history. */
export function fineTransport(
  farPc: number,
  at: (pc: number) => Medium,
  events: readonly Event[] = [],
  stepPc = 1,
) {
  if (!(Number.isFinite(farPc) && farPc >= 0 && Number.isFinite(stepPc) && stepPc > 0)) {
    throw new RangeError('Invalid path length or step');
  }
  const tau = [0, 0, 0], light = [0, 0, 0];
  const sorted = [...events].sort((a, b) => a.pc - b.pc);
  let cursor = 0, samples = 0;
  function advance(end: number) {
    const n = Math.ceil((end - cursor) / stepPc);
    if (!Number.isSafeInteger(n)) throw new RangeError('Unrepresentable sample count');
    if (!n) return;
    const ds = (end - cursor) / n;
    for (let i = 0; i < n; i++) {
      const m = at(cursor + (i + 0.5) * ds);
      for (let b = 0; b < 3; b++) {
        const dt = ds * m.extinction[b]!;
        const self = dt === 0 ? 1 : -Math.expm1(-dt) / dt;
        light[b] = light[b]! + Math.exp(-tau[b]!) * ds * self * m.emission[b]!;
        tau[b] = tau[b]! + dt;
      }
    }
    samples += n;
    cursor = end;
  }
  for (let i = 0; i < sorted.length;) {
    const pc = sorted[i]!.pc;
    if (!(pc >= 0 && pc <= farPc)) throw new RangeError('Event outside ray');
    advance(pc);
    const first = i;
    while (i < sorted.length && sorted[i]!.pc === pc) {
      const src = sorted[i++]!;
      for (let b = 0; b < 3; b++) light[b] = light[b]! + Math.exp(-tau[b]!) * src.emission[b]!;
    }
    for (let j = first; j < i; j++) {
      for (let b = 0; b < 3; b++) tau[b] = tau[b]! + sorted[j]!.tau[b]!;
    }
  }
  advance(farPc);
  return { tau, light, samples };
}

/** Two-node Gauss-Legendre on a chord contained in one trilinear cell.
 * Only the unattenuated integral is cubic-exact. No such assumption holds
 * for a reconstructed gas profile or exp(-tau) times a source. */
export function cellColumn(start: Point, end: Point, density: (p: Point) => number) {
  const dx = end[0] - start[0], dy = end[1] - start[1], dz = end[2] - start[2];
  const value = (t: number) => density([start[0] + t * dx, start[1] + t * dy, start[2] + t * dz]);
  const q = 0.5 / Math.sqrt(3);
  return Math.hypot(dx, dy, dz) * (value(0.5 - q) + value(0.5 + q)) / 2;
}
