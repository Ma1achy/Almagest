import type { Lease } from '../../gpu/lease.gpu';
import { openVolume } from '../march/picture.gpu';
import { volumeCode, volumeMarchCode, volumeSweepCode } from '../march/shader';
import { cloudGiverCode } from './laws';

export const cloudMarchCode = () => volumeMarchCode('', cloudGiverCode());
export const cloudVolumeCode = () => volumeCode('', cloudGiverCode());
export const cloudSweepCode = () => volumeSweepCode('', cloudGiverCode());
export const openCloudVolume = (lease: Lease) => openVolume(lease, '', 'Clouds', cloudGiverCode());
