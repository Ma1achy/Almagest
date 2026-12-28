import { broken } from '../../../../../src/core/result';

type Recorded = HTMLCanvasElement | GPUDevice | GPUCommandEncoder | GPUTextureView | GPUQueue | GPUAdapter | GPUBuffer;
type Members<T> = {
  [K in keyof T]?: T[K] extends (...args: never[]) => unknown
    ? (...args: never[]) => unknown
    : T[K] extends object ? Members<T[K]> : T[K];
};

export function recording<T extends Recorded>(members: Members<T>): T {
  return new Proxy(members, {
    get(target, key, receiver) {
      if (!Reflect.has(target, key)) broken(`Record the graphics member '${String(key)}' before using it`);
      return Reflect.get(target, key, receiver);
    },
  }) as T;
}
