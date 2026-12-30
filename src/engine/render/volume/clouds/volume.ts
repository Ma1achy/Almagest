import type { Lease } from '../../gpu/lease.gpu';
import { openVolume } from '../march/picture.gpu';
import { volumeCode, volumeSweepCode } from '../march/shader';
import cloudMedium from './medium.wgsl?raw';

export const cloudVolumeCode = () => volumeCode(cloudMedium);
export const cloudSweepCode = () => volumeSweepCode(cloudMedium);
export const openCloudVolume = (lease: Lease) => openVolume(lease, cloudMedium, 'Clouds');
