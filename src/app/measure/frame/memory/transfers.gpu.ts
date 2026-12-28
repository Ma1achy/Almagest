import { attempt, succeeded } from '../../../../core/result';
import { profileMs } from '../../../../core/tape/profile';
import { textureBytes } from '../../../../engine/render/gpu/memory/size';

type Operation = 'made buffer' | 'made texture' | 'sent buffer' | 'sent texture' | 'built pipeline';
export interface Transfer { operation: Operation; name: string; bytes?: number }

export function observeTransfers(device: GPUDevice, now = profileMs) {
  const { queue } = device;
  let events: Transfer[] = [], costMs = 0;
  const undo: (() => void)[] = [];
  const stop = () => { for (const restore of undo.reverse()) restore(); };
  const hook = <T extends object, K extends keyof T>(owner: T, key: K, method: T[K]) => {
    const own = Object.getOwnPropertyDescriptor(owner, key);
    owner[key] = method;
    undo.push(() => { if (own) Object.defineProperty(owner, key, own); else delete owner[key]; });
  };
  const record = (operation: Operation, name?: string, bytes?: number) => {
    const start = now();
    events.push({ operation, name: name || 'unlabelled', bytes });
    costMs += now() - start;
  };
  const opened = attempt(() => {
    const buffer = device.createBuffer.bind(device), texture = device.createTexture.bind(device);
    const send = queue.writeBuffer.bind(queue);
    hook(device, 'createBuffer', desc => {
      const made = buffer(desc);
      record('made buffer', desc.label, desc.size);
      return made;
    });
    hook(device, 'createTexture', desc => {
      const made = texture(desc);
      record('made texture', desc.label, textureBytes(desc));
      return made;
    });
    hook(queue, 'writeBuffer', (to, offset, data, first = 0, count) => {
      send(to, offset, data, first, count);
      const unit = 'BYTES_PER_ELEMENT' in data ? Number(data.BYTES_PER_ELEMENT) : 1;
      record('sent buffer', to.label, count === undefined ? data.byteLength - first * unit : count * unit);
    });
    hook(queue, 'writeTexture', new Proxy(queue.writeTexture, { apply(target, _self, args: Parameters<GPUQueue['writeTexture']>) {
      Reflect.apply(target, queue, args);
      record('sent texture', args[0].texture.label);
    } }));
    for (const key of ['createRenderPipeline', 'createComputePipeline'] as const) {
      const make = device[key];
      if (make) hook(device, key, new Proxy(make, { apply(target, self, args) {
        const made = Reflect.apply(target, self, args);
        record('built pipeline', args[0].label);
        return made;
      } }));
    }
  }, cause => ({ kind: 'cannot observe transfers', cause } as const));
  if (!opened.ok) { stop(); return opened; }
  return succeeded({
    take() { const batch = events; events = []; return batch; },
    get costMs() { return costMs; },
    stop,
  });
}
