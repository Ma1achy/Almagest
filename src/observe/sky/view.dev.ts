import { standardPressurePa } from '../../core/physics/constants';
import { flatPanel, type PanelLine } from '../../engine/render/debug-picture/cells';
import { eyeSpotOnBody, type EyeSpot } from '../../engine/render/level/eye-spot';
import type { OpenWorld, WorldHost } from '../../engine/render/level/open-world';
import type { Weather } from '../../makers/land/weather/gives';
import { sayFault, type Answer } from '../../universe/address/faces';
import { bodyKeyOf } from '../../universe/address/place-key';
import { readFace, Readings } from '../../universe/address/readings';
import { SECOND } from '../../universe/time/clock';
import { directionalSky } from '../planner';
import { observingWeatherFromSample } from '../weather';
import { dustHaze } from './air';

const ELEVATIONS_DEG = [90, 45, 15] as const;
const NO_SPOT_MESSAGE = 'Observing sky: no surface spot under the eye';

export function observingSkyView(host: WorldHost): OpenWorld {
  const readings = new Readings<Weather>({
    face: 'weather',
    lasts: 60n * SECOND,
    wake: () => host.wake(),
    read: (asked, watch) => readFace(host.take('weather'), asked, watch),
  });
  let currentAddress: string | undefined;
  let currentSpot: EyeSpot | undefined;
  let currentReading: Answer<Weather> | undefined;
  let missingSpot: string | undefined;

  return {
    roots: [],
    levels: () => ({}),
    begin(request) {
      readings.begin();
      const active = request.debug.system === 'instruments/observing-sky';
      currentAddress = active ? bodyKeyOf(request.address) : undefined;
      const spotResult = active ? eyeSpotOnBody(request, currentAddress) : undefined;
      currentSpot = spotResult?.ok ? spotResult.value : undefined;
      missingSpot = active && (!currentAddress || !spotResult?.ok)
        ? (currentAddress && spotResult && !spotResult.ok ? `Observing sky: ${spotResult.error.message}` : NO_SPOT_MESSAGE)
        : undefined;
      currentReading = currentAddress && currentSpot ? readings.at({ address: currentAddress, moment: request.time }) : undefined;
    },
    get late() { return readings.late; },
    get faults() {
      const list = readings.faults.map(([address, fault]) => `${address} ${sayFault(fault)}`);
      return missingSpot ? [...list, missingSpot] : list;
    },
    drawView(out, view, request, frameReading) {
      if (view !== 'observing-sky') return;
      const { width, height } = request.camera;
      const address = currentAddress ?? bodyKeyOf(request.address);
      const spotResult = eyeSpotOnBody(request, address, frameReading);
      const spot = spotResult.ok ? spotResult.value : currentSpot;
      if (!address || !spot) {
        missingSpot = address && !spotResult.ok ? `Observing sky: ${spotResult.error.message}` : NO_SPOT_MESSAGE;
        return;
      }
      missingSpot = undefined;
      const reading = currentAddress === address && currentReading ? currentReading : readings.at({ address, moment: request.time });
      if (!reading) {
        flatPanel(out, width, height, [{ text: `Observing sky: reading weather at ${address}...`, colour: 0xff80d8ff }]);
        return;
      }
      if (!reading.ok) {
        flatPanel(out, width, height, [{ text: `Observing sky: ${sayFault(reading.error)}`, colour: 0xff4040ff }]);
        return;
      }
      const sample = reading.value.at({ direction: spot.direction, heightM: 0, cellM: spot.cellM });
      if (!sample.ok) {
        flatPanel(out, width, height, [{ text: `Observing sky: ${sayFault(sample.error)}`, colour: 0xff4040ff }]);
        return;
      }
      const conditions = observingWeatherFromSample(sample.value);
      const lines: PanelLine[] = [
        { text: `Observing sky   ${address}   ${conditions.quality} (${conditions.observable ? 'observable' : 'blocked'})`, colour: conditions.observable ? 0xff80f0a0 : 0xff4080ff },
        { text: `Seeing ${conditions.seeingArcsec.toFixed(2)} arcsec   Wind ${conditions.windSpeedMS.toFixed(1)} m/s   Clouds ${(conditions.cloudCover * 100).toFixed(0)}%   Trans ${(conditions.cloudTransmission * 100).toFixed(0)}%` },
      ];
      for (const altitudeDeg of ELEVATIONS_DEG) {
        const sky = directionalSky({
          altDeg: altitudeDeg,
          azDeg: 0,
          heightM: conditions.altitudeM,
          sunAltDeg: conditions.solarElevationDeg,
          haze: dustHaze(conditions.dustOpticalDepth),
          cloudCover: conditions.cloudCover,
          pressureShare: Math.min(1, conditions.pressurePa / standardPressurePa),
        });
        if (!sky.ok) {
          lines.push({ text: `Alt ${altitudeDeg} deg: ${sayFault(sky.error)}`, colour: 0xff4040ff });
          continue;
        }
        const colour = sky.value.skyV >= 21 ? 0xffd0b0ff : sky.value.skyV >= 18 ? 0xff80d8ff : 0xff60c0ff;
        lines.push({
          text: `Alt ${String(altitudeDeg).padStart(2)} deg   ${sky.value.skyV.toFixed(2)} mag/arcsec2   seeing ${sky.value.seeingArcsec.toFixed(2)} arcsec   airmass ${sky.value.airMass.toFixed(2)}   ${sky.value.regime}`,
          colour,
        });
      }
      flatPanel(out, width, height, lines);
    },
  };
}
