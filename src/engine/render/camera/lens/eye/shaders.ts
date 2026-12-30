import lattice from '../../../../../core/random/lattice.wgsl?raw';
import fresnel from '../../../../../core/physics/light/fresnel.wgsl?raw';
import anatomy from '../../shaders/eye/anatomy.wgsl?raw';
import face from '../../shaders/eye/face.wgsl?raw';
import lid from '../../shaders/eye/lid.wgsl?raw';
import noise from '../../shaders/eye/noise.wgsl?raw';
import seen from '../../shaders/eye/seen.wgsl?raw';
import spread from '../../shaders/eye/spread.wgsl?raw';
import veil from '../../shaders/eye/veil.wgsl?raw';
import wave from '../../shaders/eye/wave.wgsl?raw';

const uneven = lattice + anatomy + noise;

export const eyeWaveCode = anatomy + wave;
export const eyeSpreadCode = uneven + spread;
export const eyeVeilCode = uneven + lid + veil;
export const eyeFaceCode = uneven + lid + fresnel + face;
export const eyeSeenCode = seen;
