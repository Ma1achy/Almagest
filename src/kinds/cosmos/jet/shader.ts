import latticeWgsl from '../../../core/random/lattice.wgsl?raw';
import rayStepWgsl from '../../../core/math/integration/ray-step.wgsl?raw';
import phaseWgsl from '../../../engine/render/shaders/phase.wgsl?raw';
import { resolveWgslModule } from '../../../engine/render/gpu/wgsl-modules';
import flowWgsl from './flow.wgsl?raw';

export const flowShaderSource = (): string => resolveWgslModule('kinds/cosmos/jet/flow.wgsl', {
  'kinds/cosmos/jet/flow.wgsl': flowWgsl,
  'core/random/lattice.wgsl': latticeWgsl,
  'core/math/integration/ray-step.wgsl': rayStepWgsl,
  'engine/render/shaders/phase.wgsl': phaseWgsl,
});
