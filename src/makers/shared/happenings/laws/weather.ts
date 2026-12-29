import type { Weather } from '../../../land/weather/gives';
import type { StormKind, StormRecord } from '../../../land/weather/sky/storms/storm-record';
import { seconds, steps, type Moment } from '../../../../universe/time/clock';
import { inArea, MOST_TOLD, overlaps, type Happening, type HappeningLaw, type Span, type Told } from '../record';

const DAY_S = 86400;
const STORM_CADENCE_S = 7 * DAY_S;
const LIGHTNING_WINDOW = steps(3600);

function stormTitle(kind: StormKind): string {
  switch (kind) {
    case 'extratropical-low': return 'Cyclone';
    case 'anticyclone': return 'High-pressure system';
    case 'tropical-cyclone': return 'Tropical cyclone';
    case 'dust-storm': return 'Dust storm';
    case 'giant-vortex': return 'Giant vortex';
  }
}

function stormReason(storm: StormRecord): string {
  const dropHpa = Math.round(Math.abs(storm.centralPressureAnomalyPa) / 100);
  switch (storm.kind) {
    case 'tropical-cyclone': return `warm ocean air feeds a ${Math.round(storm.peakWindMS)} m/s vortex (${dropHpa} hPa drop)`;
    case 'dust-storm': return `strong winds lift surface dust across ${Math.round(storm.radiusM / 1000)} km`;
    case 'giant-vortex': return `deep jet shear sustains a long-lived vortex of ${Math.round(storm.peakWindMS)} m/s`;
    case 'anticyclone': return `sinking air builds a ${dropHpa} hPa high-pressure ridge`;
    case 'extratropical-low': return storm.frontStrength > 0.4
      ? `baroclinic instability drives a frontal storm (${dropHpa} hPa drop)`
      : `baroclinic eddies drive a mid-latitude low (${dropHpa} hPa drop)`;
  }
}

function stormHappening(address: string, storm: StormRecord): Happening {
  const peak = storm.birthMoment + (storm.deathMoment - storm.birthMoment) / 2n;
  return {
    id: `${address}/storm/${storm.id}`,
    kind: 'storm',
    label: `${stormTitle(storm.kind)} ${storm.name}`,
    start: storm.birthMoment,
    peak,
    end: storm.deathMoment,
    strength: storm.peakWindMS,
    unit: 'm/s',
    onGround: storm.centerDir,
    reachM: storm.radiusM,
    why: stormReason(storm),
  };
}

export function weatherStorms(address: string, worldRadiusM: number, weather: Weather): HappeningLaw | null {
  const list = weather.storms;
  if (!list) return null;
  const active = list.map(storm => stormHappening(address, storm));
  const meanLifeS = list.length
    ? list.reduce((sum, storm) => sum + Math.max(DAY_S, seconds(storm.deathMoment - storm.birthMoment)), 0) / list.length
    : STORM_CADENCE_S;
  const activeRatePerS = Math.max(1, list.length) / meanLifeS;

  return {
    kind: 'storm',
    everyS: list.length ? meanLifeS / list.length : STORM_CADENCE_S,
    between(span: Span): Told {
      const lengthS = seconds(span.to - span.from);
      const about = lengthS * activeRatePerS;
      if (about > MOST_TOLD) {
        return { happenings: [], tooMany: [{ kind: 'storm', about, what: 'weather storms over this span' }] };
      }
      const happenings = active.filter(h => {
        if (!overlaps(h, span)) return false;
        if (!span.area || !h.onGround) return true;
        return inArea(worldRadiusM, h.onGround, {
          middle: span.area.middle,
          radiusM: span.area.radiusM + (h.reachM ?? 0),
        });
      });
      return { happenings, tooMany: [] };
    },
  };
}

export function weatherLightning(address: string, moment: Moment, weather: Weather): HappeningLaw {
  return {
    kind: 'lightning',
    everyS: 3600,
    between(span: Span): Told {
      if (!span.area) return { happenings: [], tooMany: [] };
      const windowEvent = { start: moment - LIGHTNING_WINDOW / 2n, end: moment + LIGHTNING_WINDOW / 2n };
      if (!overlaps(windowEvent, span)) return { happenings: [], tooMany: [] };
      const sample = weather.at({ direction: span.area.middle, cellM: Math.min(5000, Math.max(50, span.area.radiusM * 0.01)) });
      if (!sample.ok) return { happenings: [], tooMany: [] };
      const flashRate = sample.value.sky.storm.flashRatePerKm2H;
      if (!(flashRate > 0)) return { happenings: [], tooMany: [] };
      const one: Happening = {
        id: `${address}/lightning/${span.area.middle.map(x => x.toFixed(4)).join(',')}/${moment}`,
        kind: 'lightning',
        label: 'Thunderstorm lightning',
        start: windowEvent.start,
        peak: moment,
        end: windowEvent.end,
        strength: flashRate,
        unit: 'flashes/km²/h',
        onGround: span.area.middle,
        reachM: Math.min(span.area.radiusM, 5e4),
        why: `convective storm clouds discharge at ${flashRate.toFixed(2)} flashes/km²/h`,
      };
      return { happenings: [one], tooMany: [] };
    },
  };
}
