import { failed, succeeded } from '../core/result';
import type { Answer } from '../universe/address/faces';
import { darkRate, type Gear } from './gear';
import type { Exposed, Readout } from './gives';
import type { Spectrum } from './light';
import { electrons, fullScaleE, pixelSr, readVarianceE2 } from './measure';

export function readDetector(gear: Gear, exposureS: number, readout: Readout, source: Spectrum, background: Spectrum): Answer<Exposed> {
  const { channels, detectorC } = readout;
  const { sensor } = gear;
  const temperatureC = sensor.cooledC ?? detectorC;
  if (temperatureC === undefined) return failed({ kind: 'part-not-in-yet', what: 'detector temperature for dark current' });
  if (!Number.isFinite(temperatureC) || channels.length !== sensor.qe.length ||
    !channels.every(({ pixels, sourceShare, peakShare }) => Number.isSafeInteger(pixels) && pixels > 0 &&
      sourceShare >= 0 && sourceShare <= 1 && peakShare >= 0 && peakShare <= sourceShare && sourceShare <= pixels * peakShare) ||
    channels.reduce((all, channel) => all + channel.sourceShare, 0) > 1) {
    return failed({ kind: 'outside-law', law: 'detector aperture', says: 'Supply a finite temperature and one positive aperture size with consistent source and peak shares for each detector channel.' });
  }
  const gain = sensor.gains[0];
  const darkPerPixelE = darkRate(sensor, temperatureC, 0) * exposureS;
  const pixelSolidAngleSr = pixelSr(gear);
  const skyRate = electrons(gear, background), sourceRate = electrons(gear, source);
  const limitE = fullScaleE(gear, gain), readVariancePerPixelE2 = readVarianceE2(gain);
  if (!(pixelSolidAngleSr > 0 && limitE > 0 && [pixelSolidAngleSr, limitE, readVariancePerPixelE2, darkPerPixelE, ...skyRate, ...sourceRate]
    .every(value => Number.isFinite(value) && value >= 0))) {
    return failed({ kind: 'outside-law', law: 'detector', says: 'Supply finite pixel geometry, charge limits and nonnegative noise and illumination.' });
  }
  let signalE = 0, skyE = 0, darkE = 0, readNoiseVarianceE2 = 0, saturated = false;
  for (const [index, { pixels, sourceShare, peakShare }] of channels.entries()) {
    const sourceE = sourceRate[index]! * exposureS;
    const skyPerPixelE = skyRate[index]! * pixelSolidAngleSr * exposureS;
    signalE += sourceE * sourceShare;
    skyE += skyPerPixelE * pixels;
    darkE += darkPerPixelE * pixels;
    readNoiseVarianceE2 += readVariancePerPixelE2 * pixels;
    saturated ||= sourceE * peakShare + skyPerPixelE + darkPerPixelE >= limitE;
  }
  const varianceE2 = signalE + skyE + darkE + readNoiseVarianceE2;
  if (!Number.isFinite(varianceE2)) return failed({ kind: 'outside-law', law: 'exposure', says: 'Use an exposure with finite expected counts and detector variance.' });
  return succeeded({ signalE, skyE, darkE, readVarianceE2: readNoiseVarianceE2, noiseE: Math.sqrt(varianceE2), saturated });
}
