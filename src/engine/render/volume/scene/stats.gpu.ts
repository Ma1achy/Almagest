import { VT_STATS_BYTES, VtStatsWord } from '../bindings';

export async function readStats(device: GPUDevice, stats: GPUBuffer): Promise<Record<keyof typeof VtStatsWord, number>> {
  const rb = device.createBuffer({ label: 'vt stats, read', size: VT_STATS_BYTES, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const e = device.createCommandEncoder();
  e.copyBufferToBuffer(stats, 0, rb, 0, VT_STATS_BYTES);
  device.queue.submit([e.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const s = new Uint32Array(rb.getMappedRange().slice(0));
  rb.destroy();
  return Object.fromEntries(Object.entries(VtStatsWord).map(([k, i]) => [k, s[i]!])) as Record<keyof typeof VtStatsWord, number>;
}
