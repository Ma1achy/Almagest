import { Pipes, compute, render, sheet } from '../pipes.gpu';
import { drawnShader } from '../records';

export function makeMarks(device: GPUDevice, format: GPUTextureFormat) {
  const mod = (f: 'cells' | 'marks' | 'page') => device.createShaderModule({ code: drawnShader(f), label: 'drawn ' + f }),
    c = mod('cells'),
    m = mod('marks'),
    pipe = (entryPoint: string) => compute(device, c, 'drawn ' + entryPoint, entryPoint);
  const draw = (vs: string, fs: string, op: GPUBlendOperation) => {
    const part: GPUBlendComponent = op === 'max' ? { operation: 'max', srcFactor: 'one', dstFactor: 'one' } : { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, label = 'drawn ' + vs;
    return render(
      device,
      label,
      {
        label,
        layout: 'auto',
        vertex: { module: m, entryPoint: vs },
        fragment: { module: m, entryPoint: fs, targets: [{ format: 'rgba16float', blend: { color: part, alpha: part } }] },
        primitive: { topology: 'triangle-strip' } }
    );
  };
  return new Pipes({
    wanted: pipe('wanted'),
    offered: pipe('offered'),
    cutoff: pipe('cutoff'),
    line: draw('vs_line', 'fs_line', 'max'),
    ribbon: draw('vs_ribbon', 'fs_ribbon', 'max'),
    quad: draw('vs_quad', 'fs_ribbon', 'add'),
    bead: draw('vs_bead', 'fs_bead', 'add'),
    hatch: draw('vs_hatch', 'fs_line', 'max'),
    pen: draw('vs_pen', 'fs_pen', 'max'),
    stamp: draw('vs_stamp', 'fs_stamp', 'add'),
    dot: draw('vs_dot', 'fs_dot', 'add'),
    band: draw('vs_band', 'fs_band', 'add'),
    page: sheet(device, mod('page'), 'drawn page', 'vs', 'fs', format) });
}
