import store from './store.wgsl?raw';
import filled from './filled.wgsl?raw';
import sheet from './sheet.wgsl?raw';
import frontMap from './front-map.wgsl?raw';
import craftedGas from './crafted-gas.wgsl?raw';
import crafted from './crafted.wgsl?raw';
import front from './front.wgsl?raw';
import ray from './ray.wgsl?raw';

export const nebulaShaders = [store, filled, sheet, frontMap, craftedGas, crafted, front, ray] as const;
