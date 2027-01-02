import { atan2, cos, hypot, sin } from '../../../core/math/det';
import { eclipticVector, fromSpherical, precess, sidereal } from '../../../core/physics/frames/sky';
import { add, cross, dot, scale, type Vector3 } from '../../../core/math/vec';
import { DAY, siderealS, type Body, type StarSystem } from '../record';
import { equator, orbitAxes } from '../orbits/orbit';
import { J2000_TO_ZERO_TT_S, JULIAN_CENTURY_S, TT_MINUS_UTC_AT_ZERO_S } from '../../time/julian';
import { LUNAR_ROTATION } from './lunar-rotation';

interface Rotation {
  raDeg: number;
  decDeg: number;
  meridianDeg: number;
  degreesPerDay: number;
  primeAtZero?: Vector3;
}

const century = J2000_TO_ZERO_TT_S / JULIAN_CENTURY_S;
// source: IERS Greenwich mean sidereal time on UT1, with UTC as the approximation at the engine epoch.
const greenwich = precess({ raDeg: sidereal(2451545 + (J2000_TO_ZERO_TT_S - TT_MINUS_UTC_AT_ZERO_S) / DAY), decDeg: 0 }, century, true);
const greenwichAtZero = eclipticVector(fromSpherical(greenwich.raDeg, greenwich.decDeg));
// source: Archinal et al. 2018, IAU 2015 Mars orientation; dominant pole and meridian terms.
const marsSlowAngle = (baseDeg: number) => (baseDeg + .5042615 * century) * Math.PI / 180;
const neptuneAngleRad = (357.85 + 52.316 * century) * Math.PI / 180;

// source: Archinal et al. 2018, IAU 2015 rotation report, north poles, W at J2000.0 and W rates; short periodic terms omitted except Moon and Neptune.
// source: Archinal et al. 2018, IAU 2015 rotation report, Neptune satellite angle N7.
const tritonAngleRad = (177.85 + 52.316 * century) * Math.PI / 180;
const harmonics = (amplitudes: readonly number[], wave: (angle: number) => number) =>
  amplitudes.reduce((sum, amplitude, i) => sum + amplitude * wave((i + 1) * tritonAngleRad), 0);

export const SOLAR_ROTATIONS = {
  Sun: { raDeg: 286.13, decDeg: 63.87, meridianDeg: 84.176, degreesPerDay: 14.1844 },
  Mercury: { raDeg: 281.0103 - .0328 * century, decDeg: 61.4155 - .0049 * century, meridianDeg: 329.5988, degreesPerDay: 6.1385108 },
  Venus: { raDeg: 272.76, decDeg: 67.16, meridianDeg: 160.20, degreesPerDay: -1.4813688 },
  Earth: { raDeg: -.641 * century, decDeg: 90 - .557 * century, meridianDeg: 190.147, degreesPerDay: 360.9856235, primeAtZero: greenwichAtZero },
  Moon: LUNAR_ROTATION,
  Mars: { raDeg: 317.269202 - .10927547 * century + .419057 * sin(marsSlowAngle(79.398797)),
    decDeg: 54.432516 - .05827105 * century + 1.591274 * cos(marsSlowAngle(166.325722)),
    meridianDeg: 176.049863 + .584542 * sin(marsSlowAngle(95.391654)), degreesPerDay: 350.891982443297 },
  Jupiter: { raDeg: 268.056595 - .006499 * century, decDeg: 64.495303 + .002413 * century, meridianDeg: 284.95, degreesPerDay: 870.536 },
  Saturn: { raDeg: 40.589 - .036 * century, decDeg: 83.537 - .004 * century, meridianDeg: 38.90, degreesPerDay: 810.7939024 },
  Uranus: { raDeg: 257.311, decDeg: -15.175, meridianDeg: 203.81, degreesPerDay: -501.1600928 },
  Neptune: { raDeg: 299.36 + .7 * sin(neptuneAngleRad), decDeg: 43.46 - .51 * cos(neptuneAngleRad),
    meridianDeg: 249.978 - .48 * sin(neptuneAngleRad), degreesPerDay: 541.1397757 },
  Io: { raDeg: 268.05 - .009 * century, decDeg: 64.50 + .003 * century, meridianDeg: 200.39, degreesPerDay: 203.4889538 },
  Europa: { raDeg: 268.08 - .009 * century, decDeg: 64.51 + .003 * century, meridianDeg: 36.022, degreesPerDay: 101.3747235 },
  Ganymede: { raDeg: 268.20 - .009 * century, decDeg: 64.57 + .003 * century, meridianDeg: 44.064, degreesPerDay: 50.3176081 },
  Callisto: { raDeg: 268.72 - .009 * century, decDeg: 64.83 + .003 * century, meridianDeg: 259.51, degreesPerDay: 21.5710715 },
  Titan: { raDeg: 39.4827, decDeg: 83.4279, meridianDeg: 186.5855, degreesPerDay: 22.5769768 },
  Triton: {
    raDeg: 299.36 + harmonics([-32.35, -6.28, -2.08, -.74, -.28, -.11, -.07, -.02, -.01], sin),
    decDeg: 41.17 + harmonics([22.55, 2.10, .55, .16, .05, .02, .01], cos),
    meridianDeg: 296.53 + harmonics([22.25, 6.73, 2.05, .74, .28, .11, .05, .02, .01], sin), degreesPerDay: -61.2572637,
  },
  Pluto: { raDeg: 132.993, decDeg: -6.163, meridianDeg: 302.695, degreesPerDay: 56.3625225 },
  Charon: { raDeg: 132.993, decDeg: -6.163, meridianDeg: 122.695, degreesPerDay: 56.3625225 },
  Ceres: { raDeg: 291.421, decDeg: 66.758, meridianDeg: 170.650, degreesPerDay: 952.1532 },
  Vesta: { raDeg: 309.031, decDeg: 42.235, meridianDeg: 285.39, degreesPerDay: 1617.3329428 },
  // source: ESTIMATE from the Giotto-era Halley non-principal-axis solutions of Belton et al. 1991; mean turn around 2–3 days, pole within tens of degrees.
  Halley: { raDeg: 114, decDeg: -16, meridianDeg: 0, degreesPerDay: 360 / 2.2 },
} satisfies Record<string, Rotation>;

type Spin = Pick<Body, 'day' | 'tilt' | 'lean' | 'turn' | 'turnWithOrbit'>;

// source: IAU 2015, rotation is signed W about the specified north pole; W starts at the ascending node of the body's equator on the ICRF equator.
export function rotationOf(system: StarSystem, body: Pick<Body, 'about' | 'orbit' | 'locked'>, model: Rotation): Spin {
  const pole = eclipticVector(fromSpherical(model.raDeg, model.decDeg));
  const node = eclipticVector(fromSpherical(model.raDeg + 90, 0));
  const days = J2000_TO_ZERO_TT_S / DAY;
  const meridianRad = ((model.meridianDeg + model.degreesPerDay * days) % 360) * Math.PI / 180;
  const meridian = model.primeAtZero ?? add(scale(node, cos(meridianRad)), cross(pole, node), sin(meridianRad));
  const basis = orbitAxes(system, body.about, body.orbit ?? { inc: 0, node: 0, peri: 0 });
  const [p, q, normal] = basis;
  const px = dot(pole, p), py = dot(pole, q);
  const tilt = atan2(hypot(px, py), dot(pole, normal));
  const lean = atan2(py, px);
  // source: OURS, a world that turns with its round takes the time of its fitted orbit, which the measured rate has to some eight digits: so it keeps its near side at any date
  const day = body.locked && body.orbit?.secular ? Math.sign(model.degreesPerDay) * siderealS(body.orbit, 0) : DAY * 360 / model.degreesPerDay;
  const [x, y] = equator(system, { ...body, tilt, lean });
  const turn = atan2(dot(meridian, y), dot(meridian, x)) / (2 * Math.PI);
  return { day, tilt, lean, turn, ...body.locked && { turnWithOrbit: false } };
}
