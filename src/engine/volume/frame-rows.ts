/** Rows of a frame: what its bands see of each galaxy, and the infrared and nebula tables of its filters. */
import { DIR_BLOCKS, DIR_ROWS, dustIrTable } from './dust-ir';
import { DUST_Q_PAH_DEFAULT, dustIrFluxScale } from './dust-power';
import { VT_COLOUR_ROWS, VT_FRAME_ROWS, VT_SYSTEM_ROWS, VtBandRows, VtFrameRow, VtFrameRows, VtSysRows } from './layout';
import { KPC, TAU_V_PER_H } from '../../core/spectrum-domain';
import { hiiFrameRow } from '../../kinds/nebula/hii-gpu';
import { scatteredLight } from '../../makers/galaxy/generator';
import { type VtScene, type GalaxyBands, MAX_SYSTEMS } from './scene';

/** Tables of all filters, and those that the next march reads. */
export interface LutBuffers { tables: GPUBuffer; dustIr: GPUBuffer; dustIrAll: GPUBuffer; coloursAll: GPUBuffer }

const rgb = (c: ArrayLike<number>) => ({ r: c[0]!, g: c[1]!, b: c[2]! });

/** The frame's rows, and the band and colour rows of each galaxy. `r`: room for the frame's. */
export function writeFrameRows(Q: GPUQueue, tables: GPUBuffer, r: Float32Array, gamer: readonly [number, number, number, number], sc: VtScene | null,
  galaxies: readonly GalaxyBands[], dustOn: number, light: { fMs: number; boost: number }, stepK: number) {
  const n = sc?.content.length ?? 0;
  const seen = Array.from({ length: Math.max(n, 1) }, (_, i) => galaxies[Math.min(i, galaxies.length - 1)]!);
  const over = (f: (...x: number[]) => number) => [0, 1, 2].map((c) => f(...seen.map((g) => g.k[c]!)));
  r.fill(0);
  const [all, one, two, three] = gamer;
  VtFrameRows.writeSome({ gamer: { all, one, two, three }, steps: { least: stepK, hydrogen: seen.some((g) => g.hydrogenLine.some((x) => x > 0)) ? 1 : 0 },
    extLeast: rgb(over(Math.min)), extMost: rgb(over(Math.max)), ...sc?.hii.regions.length ? { regions: hiiFrameRow(sc.hii) } : {} }, r);
  Q.writeBuffer(tables, 0, r.subarray(0, 4 * VtFrameRow.places) as Float32Array<ArrayBuffer>);
  if (!sc) return;
  // Line light per hydrogen atom, times the atoms of one unit of dust depth over a world unit squared.
  const atoms = (KPC * sc.kpcPerUnit) ** 2 / TAU_V_PER_H;
  seen.forEach((g, i) => {
    const row = VT_FRAME_ROWS + VT_SYSTEM_ROWS * i;
    Q.writeBuffer(tables, VtSysRows.byte(row, 'bands'), VtBandRows.patch({
      ext: { ...rgb(g.k), dust: dustOn }, albedo: { ...rgb(g.albedo), more: light.fMs * scatteredLight(sc.ctxs[i]!.params) }, phase: rgb(g.g),
      warm: { none: 0, power: dustIrFluxScale(sc.kpcPerUnit), pah: DUST_Q_PAH_DEFAULT, on: dustOn > 0 ? 1 : 0 },
      line: { boost: light.boost, ...rgb(g.hydrogenLine.map((x) => x * atoms)) } }).data);
    Q.writeBuffer(tables, VtSysRows.byte(row, 'colour'), g.nebula[0] as Float32Array<ArrayBuffer>);
  });
}

/** The dust's infrared rows of each galaxy, of the display's band table (block 0) and of each supplementary filter's; and the nebulae's colours. */
export function writeLuts(Q: GPUQueue, b: LutBuffers, galaxies: readonly GalaxyBands[]): { blocks: number; systems: number } {
  const blocks = Math.min(galaxies[0]!.tables.length, 4), systems = Math.min(galaxies.length, MAX_SYSTEMS);
  const row = 16 * DIR_ROWS;
  galaxies.slice(0, MAX_SYSTEMS).forEach((g, s) => g.nebula.slice(0, 4).forEach((c, i) =>
    Q.writeBuffer(b.coloursAll, (4 * s + i) * 16 * VT_COLOUR_ROWS, c as Float32Array<ArrayBuffer>)));
  galaxies.slice(0, MAX_SYSTEMS).forEach((g, s) => g.tables.slice(0, 4).forEach((t, i) => {
    const rows = dustIrTable(t) as Float32Array<ArrayBuffer>, at = DIR_BLOCKS * s * row;
    // The single-filter case never changes blocks inside a submission.
    if (blocks === 1) { Q.writeBuffer(b.dustIr, at, rows); return; }
    Q.writeBuffer(b.dustIrAll, (4 * s + i) * row, rows);
    Q.writeBuffer(b.dustIr, at + (i + 1) * row, rows);
  }));
  return { blocks, systems };
}

/** The rows l_nebula reads, for a march that carries several layers: those of every galaxy, one after another. */
export function copyNebula(enc: GPUCommandEncoder, b: LutBuffers, blocks: number, block: number, to: GPUBuffer, at: number) {
  const bytes = 16 * VT_COLOUR_ROWS;
  for (let s = 0; s < MAX_SYSTEMS; s++) enc.copyBufferToBuffer(b.coloursAll, (4 * s + Math.min(block, Math.max(blocks, 1) - 1)) * bytes, to, at + s * bytes, bytes);
}

/** Selects the rows of band table `block` for the marches encoded next. */
export function selectIr(enc: GPUCommandEncoder, b: LutBuffers, blocks: number, systems: number, block: number) {
  if (blocks <= 1) return;
  const row = 16 * DIR_ROWS;
  for (let s = 0; s < systems; s++)
    enc.copyBufferToBuffer(b.dustIrAll, (4 * s + Math.min(block, blocks - 1)) * row, b.dustIr, DIR_BLOCKS * s * row, row);
  const colours = 16 * VT_COLOUR_ROWS;
  for (let s = 0; s < systems; s++)
    enc.copyBufferToBuffer(b.coloursAll, (4 * s + Math.min(block, blocks - 1)) * colours, b.tables, VtSysRows.byte(VT_FRAME_ROWS + VT_SYSTEM_ROWS * s, 'colour'), colours);
}
