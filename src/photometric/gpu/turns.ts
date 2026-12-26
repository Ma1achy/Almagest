/**
 * Whoever makes something large anew beside the old one holds it twice for a while. One at a time: a maker takes the turn for each part, and gives it back once the old part is given back.
 * One that is done within a frame asks `turnFree` and else tries again in the next.
 */
const last = new WeakMap<GPUDevice, Promise<void>>(), out = new WeakMap<GPUDevice, number>();
/** Waits for those who asked before. The function that comes gives the turn back. */
export async function takeTurn(device: GPUDevice): Promise<() => void> {
  const before = last.get(device); let end!: () => void; last.set(device, new Promise<void>(r => { end = r; })); out.set(device, (out.get(device) ?? 0) + 1); await before;
  let held = true; return () => { if (!held) return; held = false; out.set(device, out.get(device)! - 1); end(); };
}
/** Nobody has the turn, and nobody waits for it. */
export const turnFree = (device: GPUDevice): boolean => !out.get(device);
