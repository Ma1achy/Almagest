import { ELP_LUNAR, lunarMean } from '../../../core/physics/orbits/elp-lunar';
import { PRECESSION_DEG_PER_JULIAN_CENTURY } from '../../../core/physics/frames/sky';
import type { Orbit } from '../record';
import { fittedOrbit } from './fitted-orbit';

const [longitudeDeg, longitudeRate] = lunarMean.longitudeDeg;
const [anomalyDeg, anomalyRate] = lunarMean.anomalyDeg;
const [latitudeArgumentDeg, latitudeArgumentRate] = lunarMean.latitudeArgumentDeg;
const meanRate = longitudeRate - PRECESSION_DEG_PER_JULIAN_CENTURY;

// source: NASA Moon Fact Sheet, mean orbit size in AU, eccentricity and inclination to the ecliptic; Meeus ch. 47, mean longitude, anomaly and argument of latitude.
export const LUNAR_ORBIT: Orbit = {
  ...fittedOrbit([
    [.00256956, .0549, 5.145, longitudeDeg, longitudeDeg - anomalyDeg, longitudeDeg - latitudeArgumentDeg],
    [0, 0, 0, meanRate, meanRate - anomalyRate, meanRate - latitudeArgumentRate],
  ]),
  frame: 'system',
  series: ELP_LUNAR,
};
