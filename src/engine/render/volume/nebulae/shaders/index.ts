import store from './store.wgsl?raw';
import filled from './filled.wgsl?raw';
import sheet from './sheet.wgsl?raw';
import front from './front.wgsl?raw';
import ray from './ray.wgsl?raw';

export const nebulaShaders = [store, filled, sheet, front, ray] as const;
