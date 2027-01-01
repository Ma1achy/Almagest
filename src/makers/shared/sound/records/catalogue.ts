import { EDGE_LOAD_RMS, OBJECT_SOUNDS } from './objects';
import type { FollowsCause, Range, SoundPart, SoundRecord } from './form';

const range = (value: number, min: number, max: number, unit: string): Range => ({ value, min, max, unit });
const as = (cause: string, times = 1): FollowsCause => ({ cause, times });
const byPower = (cause: string, at: number, power: number): FollowsCause => ({ cause, at, power });

const WIND = { windMs: range(6, 0.5, 35, 'm/s'), gustShare: range(0.3, 0, 0.8, 'of the wind') };
const inWind = { speedMs: as('windMs'), gustShare: as('gustShare') };
const LEAF_NOISE = 'Loudness by wind after Fegeant 1999, Acustica 85, 228, and Bolin 2009, from memory: about 43 dB at 5 m/s and 55 to 58 dB at 10 m/s within a wood. PRIOR.';
const LIKELY = 'PRIOR: loudness and counts typed as likely values, not measured.';
const FROM_CAUSES = 'Loudness follows from what meets, how heavy and how fast; the sizes and speeds are likely values (PRIOR).';

const RAIN = { rainMmH: range(8, 0.05, 80, 'mm/h') };
// source: Marshall and Palmer 1948: drops grow as the 0.21 power of the rain; a drop of 2 mm falls at 6.5 m/s (Gunn and Kinzer 1949).
const DROP = { dropSpread: 0.5, strikerKg: 4.2e-6, strikerRadiusM: 0.001, speedMs: 6.5, rateHz: 60, pitchSpread: 0.35 };
// source: constant drag, terminal speed scales as sqrt(diameter). Marshall and Palmer diameter exponent 0.21.
const dropSpeed = byPower('rainMmH', 8, 0.21 / 2);
const fall = { fallMs: dropSpeed, fallKgS: as('rainMmH', 1 / 3600) };
const byRain = { speedMs: dropSpeed, rateHz: byPower('rainMmH', 8, 0.75), strikerKg: byPower('rainMmH', 8, 0.63), strikerRadiusM: byPower('rainMmH', 8, 0.21) };
// source: PRIOR: the share of the motion of the drops on a square metre that is heard 1 m off; a millimetre an hour is 1 / 3600 kg each second on it.
const RAIN_SOUND_SHARE = 8e-6;
// source: capillary length of water at 20 C under standard gravity, about 2.7 mm (IAPWS R1-76 surface tension). PRIOR: pendant drop of this radius at release.
const PENDANT_RADIUS_M = 0.0027;
// source: PRIOR: split the fracture's acoustic work evenly between the initial pulse and the travelling plate wave.
const FRACTURE_SHARE = 0.000003;
const dripping = { strikerKg: DROP.strikerKg, speedMs: DROP.speedMs, soundShare: RAIN_SOUND_SHARE / 2 };
const dropMass = { strikerKg: byPower('radiusM', DROP.strikerRadiusM, 3) };
const spray = (peakHz: number): SoundPart => ({ name: 'spray', law: 'foliage', numbers: { peakHz, fallMs: DROP.speedMs, soundShare: RAIN_SOUND_SHARE / 2, speedMs: 5, gustShare: 0.06 }, follows: fall });
const splashes: SoundPart = { name: 'splashes', pulse: 'drop', law: 'crackle', numbers: {
    rateHz: DROP.rateHz, fallMs: DROP.speedMs, soundShare: RAIN_SOUND_SHARE / 2, pushS: 2 * DROP.strikerRadiusM / DROP.speedMs, riseS: 0.00004,
  }, follows: { ...fall, rateHz: byRain.rateHz, pushS: dropSpeed } };
const rainOn = (id: string, stuff: string, summary: string, shape: 'ground' | 'plate' | 'membrane', body: Record<string, number>, hiss: SoundPart): SoundRecord => ({
  id, kind: 'weather', summary, medium: 'earth-air', heardAtM: 1, stuffs: { ground: stuff }, causes: RAIN, source: `${FROM_CAUSES} Spray: ${LIKELY}`,
  parts: [{ name: 'drops', pulse: 'drop', law: 'strike', shape, struck: 'ground', numbers: { ...DROP, ...body }, follows: byRain }, splashes, hiss],
});

const LIST: readonly SoundRecord[] = [
  ...OBJECT_SOUNDS,
  { id: 'wind-grass', kind: 'weather', summary: 'Wind in blades of grass', medium: 'earth-air', heardAtM: 5, causes: WIND, source: LEAF_NOISE, parts: [
    { name: 'blades', law: 'foliage', numbers: { patchM: 0.32, flutterShare: 0.48, peakHz: 2600, loudPa: 0.0019, loudAtMs: 5, speedPower: 2 }, follows: inWind, ranges: { peakHz: { min: 1400, max: 4500, unit: 'Hz' } } },
    { name: 'stalks', law: 'edge', numbers: { widthM: 0.0035, sharpness: 2.2, loudPa: 0.0006, loudAtMs: 5, speedPower: 2.4 }, follows: inWind },
  ] },
  { id: 'wind-leaves', kind: 'weather', summary: 'Wind in broad leaves', medium: 'earth-air', heardAtM: 5, causes: WIND, source: LEAF_NOISE, parts: [
    { name: 'foliage', law: 'foliage', numbers: { patchM: 0.58, flutterShare: 0.92, peakHz: 2100, loudPa: 0.003, loudAtMs: 5, speedPower: 2.1, gustS: 2.8 }, follows: inWind, ranges: { peakHz: { min: 1100, max: 3600, unit: 'Hz' } } },
  ] },
  { id: 'wind-needles', kind: 'weather', summary: 'Wind in the needles of conifers', medium: 'earth-air', heardAtM: 5, causes: WIND, source: LEAF_NOISE, parts: [
    { name: 'needles', law: 'edge', numbers: { patchM: 1.3, flutterShare: 0.36, widthM: 0.0012, sharpness: 3.4, loudPa: 0.0032, loudAtMs: 5, speedPower: 2.4, gustS: 3.2 }, follows: inWind, ranges: { widthM: { min: 0.0008, max: 0.0022, unit: 'm' } } },
  ] },
  { id: 'wind-chimney', kind: 'weather', summary: 'Wind across a flue', medium: 'earth-air', heardAtM: 1, causes: { ...WIND, depthM: range(1.75, 0.1, 12, 'm') }, source: LIKELY, parts: [
    { name: 'column', law: 'hole', numbers: { sharpness: 12, widthM: 0.2, spanM: 0.2, loadRms: EDGE_LOAD_RMS }, follows: { ...inWind, depthM: as('depthM') } },
    { name: 'rim', law: 'edge', numbers: { widthM: 0.028, spanM: 0.2, loadRms: EDGE_LOAD_RMS }, follows: inWind },
  ] },
  { id: 'wind-wall', kind: 'weather', summary: 'Wind around a wall', medium: 'earth-air', heardAtM: 1, causes: { ...WIND, widthM: range(0.12, 0.01, 2, 'm') }, source: LIKELY, parts: [
    { name: 'wake', law: 'edge', numbers: { sharpness: 1.2, spanM: 2, loadRms: EDGE_LOAD_RMS, gustS: 4 }, follows: { ...inWind, widthM: as('widthM') } },
  ] },
  { id: 'wind-rock', kind: 'weather', summary: 'Wind about a round rock and its clefts', medium: 'earth-air', heardAtM: 5, causes: { ...WIND, rockM: range(0.45, 0.08, 4, 'm') }, source: LIKELY, parts: [
    { name: 'wake', law: 'edge', numbers: { sharpness: 1.6, loudPa: 0.0025, loudAtMs: 5, speedPower: 3, gustS: 3.5 }, follows: { ...inWind, widthM: as('rockM') } },
    { name: 'cleft', law: 'hole', numbers: { sharpness: 7, loudPa: 0.0009, loudAtMs: 5, speedPower: 3, gustS: 4.1 }, follows: { ...inWind, depthM: as('rockM', 1.2) } },
  ] },
  { id: 'rain-water', kind: 'weather', summary: 'Rain on water', medium: 'earth-air', heardAtM: 1, causes: RAIN, source: LIKELY, parts: [
    { name: 'bubbles', law: 'bubble', numbers: { radiusM: 0.0014, radiusOctaves: 0.75, rateHz: DROP.rateHz, fallMs: DROP.speedMs, soundShare: RAIN_SOUND_SHARE / 2 }, follows: { ...fall, rateHz: byPower('rainMmH', 8, 0.75), radiusM: byPower('rainMmH', 8, 0.21) } }, spray(3800),
  ] },
  { id: 'rain-splash', kind: 'weather', summary: 'Rain splashes', medium: 'earth-air', heardAtM: 1, causes: RAIN, source: FROM_CAUSES, parts: [splashes] },
  rainOn('rain-roof', 'steel', 'Rain on a sheet roof', 'plate', { sizeM: 0.24, thicknessM: 0.0008, beddingLoss: 0.012 }, spray(4200)),
  rainOn('rain-cloth', 'canvas', 'Rain on taut cloth', 'membrane', { sizeM: 0.17, thicknessM: 0.0005, tensionNm: 260, beddingLoss: 0.045 }, spray(2500)),
  rainOn('rain-rock', 'basalt', 'Rain on stone', 'ground', {}, spray(4600)),
  rainOn('rain-soil', 'soil', 'Rain on earth', 'ground', {}, spray(2200)),
  rainOn('rain-leaves', 'leaf', 'Rain on leaves', 'plate', { sizeM: 0.02, thicknessM: 0.00022, beddingLoss: 0.05, modeCount: 6 }, spray(3000)),
  { id: 'drip', kind: 'world', summary: 'Drops falling into a pool', medium: 'earth-air', heardAtM: 1, causes: { everyS: range(1.1, 0.1, 12, 's'), radiusM: range(PENDANT_RADIUS_M, 0.0003, 0.004, 'm') }, source: LIKELY, parts: [
    { name: 'pocket', law: 'bubble', on: 'strike', pulse: 'drop', numbers: { jitter: 0.56, radiusOctaves: 0.32, ...dripping }, follows: { ...dropMass, radiusM: as('radiusM'), periodS: as('everyS') } },
    { name: 'splash', law: 'crackle', on: 'strike', pulse: 'drop', numbers: { jitter: 0.56, pushS: 0.00045, ...dripping }, follows: { ...dropMass, periodS: as('everyS') } },
  ] },
  { id: 'bubbles', kind: 'world', summary: 'Bubbles under water', medium: 'water', heardAtM: 1, causes: { rateHz: range(24, 1, 200, 'Hz'), bubbleHz: { ...range(1500, 1, 20000, 'Hz'), optional: true }, radiusM: range(0.002, 0.0002, 0.012, 'm') }, source: LIKELY, parts: [
    { name: 'air', law: 'bubble', numbers: { radiusOctaves: 0.9, loudPa: 0.24 }, follows: { bubbleHz: as('bubbleHz'), rateHz: as('rateHz'), radiusM: as('radiusM') } },
  ] },
  { id: 'stream', kind: 'weather', summary: 'A stream over stones', medium: 'earth-air', heardAtM: 1, causes: { flowMs: range(1.4, 0.05, 15, 'm/s') }, source: LIKELY + ' Bubble size growing as the square root of speed is a prior.', parts: [
    { name: 'bubbles', law: 'bubble', numbers: { radiusM: 0.0028, radiusOctaves: 0.9, rateHz: 95, loudPa: 0.013 }, follows: { radiusM: byPower('flowMs', 1.4, 0.5), rateHz: byPower('flowMs', 1.4, 1.3), loudPa: byPower('flowMs', 1.4, 1.1) } },
    { name: 'flow', law: 'turbulence', numbers: { peakHz: 420, loudPa: 0.0094, loudAtMs: 1.4, speedPower: 1.5, gustS: 1.4 }, follows: { speedMs: as('flowMs') } },
  ] },
  { id: 'surf', kind: 'weather', summary: 'Waves that break on shingle', medium: 'earth-air', heardAtM: 1, stuffs: { shore: 'shingle' }, causes: { waveM: range(1.5, 0.001, 8, 'm'), waveS: range(7.5, 0.1, 24, 's') }, source: LIKELY, parts: [
    { name: 'breaker', pulse: 'crest', law: 'turbulence', numbers: { peakShare: 0.18, jitter: 0.22, peakHz: 140, loudPa: 0.65, speedMs: 6, loudAtMs: 6, gustShare: 0.25 }, follows: { loudPa: byPower('waveM', 1.5, 1.25), periodS: as('waveS'), durationS: as('waveS', 0.65) } },
    { name: 'foam', pulse: 'crest', law: 'bubble', numbers: { peakShare: 0.38, jitter: 0.22, radiusM: 0.0018, radiusOctaves: 1.1, rateHz: 140, loudPa: 0.14 }, follows: { loudPa: byPower('waveM', 1.5, 1.1), periodS: as('waveS'), durationS: as('waveS', 0.92) } },
    { name: 'backwash', pulse: 'crest', law: 'roll', shape: 'sphere', struck: 'shore', striker: 'shore', numbers: { speedMs: 0.6, touchM2: 2, phase: 0.48, peakShare: 0.4, jitter: 0.22 }, follows: { speedMs: byPower('waveM', 1.5, 0.5), periodS: as('waveS'), durationS: as('waveS', 0.42) } },
  ] },
  { id: 'thunder', kind: 'weather', summary: 'Thunder from a crooked channel, claps near by and a long roll far off', medium: 'earth-air', heardAtM: { cause: 'distanceM' }, causes: { distanceM: range(1200, 80, 15000, 'm'), channelM: range(3200, 400, 9000, 'm'), energyJPerM: range(4e4, 5e3, 3e5, 'J/m') }, source: 'Its laws carry their sources.', parts: [
    { name: 'channel', law: 'thunder', on: 'burst', numbers: { periodS: 40 }, follows: { distanceM: as('distanceM'), channelM: as('channelM'), energyJPerM: as('energyJPerM') } },
  ] },
  { id: 'footstep', kind: 'animals', summary: 'Steps by weight, sole and ground', medium: 'earth-air', heardAtM: 1, stuffs: { ground: 'gravel', sole: 'grey rubber' }, causes: { weightKg: range(75, 2, 5000, 'kg'), strideS: range(0.55, 0.2, 3, 's') }, source: FROM_CAUSES, parts: [
    { name: 'heel', pulse: 'stride', law: 'strike', on: 'step', shape: 'ground', struck: 'ground', striker: 'sole', numbers: { strikerRadiusM: 0.03, speedMs: 0.35, jitter: 0.09 },
      follows: { strikerKg: as('weightKg', 0.035), strikerRadiusM: byPower('weightKg', 75, 0.33), periodS: as('strideS') } },
    { name: 'bed', pulse: 'stride', law: 'tread', on: 'step', struck: 'ground', numbers: { footM: 0.07, jitter: 0.09 }, follows: { loadKg: as('weightKg'), footM: byPower('weightKg', 75, 0.33), periodS: as('strideS'), stanceS: as('strideS', 1.1) } },
  ] },
  { id: 'footstep-boards', kind: 'animals', summary: 'Steps on a floor of boards that swings', medium: 'earth-air', heardAtM: 1, stuffs: { floor: 'planks', sole: 'grey rubber' }, causes: { weightKg: range(75, 2, 5000, 'kg'), strideS: range(0.55, 0.2, 3, 's') }, source: FROM_CAUSES, parts: [
    { name: 'heel', pulse: 'stride', law: 'strike', on: 'step', shape: 'plate', struck: 'floor', striker: 'sole', numbers: { sizeM: 0.6, thicknessM: 0.022, beddingLoss: 0.08, strikerRadiusM: 0.03, speedMs: 0.35, jitter: 0.09 }, follows: { strikerKg: as('weightKg', 0.0345), strikerRadiusM: byPower('weightKg', 75, 0.33), periodS: as('strideS') } },
    // source: ESTIMATE, a 0.15 by 0.6 m board span between joists (radius 0.17 m, 22 mm thick) with the floor's bedding loss, struck by the 0.05% leading edge of the heel.
    { name: 'plank', pulse: 'stride', law: 'strike', on: 'step', shape: 'plate', struck: 'floor', striker: 'sole',
      numbers: { sizeM: 0.17, thicknessM: 0.022, beddingLoss: 0.08, strikerRadiusM: 0.01, speedMs: 0.35, jitter: 0.09, modeCount: 6 },
      follows: { strikerKg: as('weightKg', 0.0005), strikerRadiusM: byPower('weightKg', 75, 0.33), periodS: as('strideS') } },
  ] },
  { id: 'ice-crack', kind: 'world', summary: 'A sheet fracturing and ringing', medium: 'earth-air', heardAtM: 1,
    stuffs: { sheet: 'clear ice' }, source: 'Kirchhoff plate dispersion. PRIOR: rupture energy, rate and coupling.',
    causes: { thicknessM: range(0.06, 0.005, 2, 'm'), alongM: range(85, 1, 500, 'm'), energyJ: range(20, 0.1, 5000, 'J'), rateHz: range(1.2, 0.01, 10, 'Hz') },
    parts: [
      { name: 'fracture', law: 'crackle', pulse: 'fracture', on: 'burst', numbers: { soundShare: FRACTURE_SHARE / 2, pushS: 0.00038 }, follows: { rateHz: as('rateHz'), energyJ: as('energyJ') } },
      { name: 'sheet', law: 'flexure', pulse: 'fracture', on: 'burst', struck: 'sheet', numbers: { soundShare: FRACTURE_SHARE / 2 },
        follows: { thicknessM: as('thicknessM'), alongM: as('alongM'), energyJ: as('energyJ'), rateHz: as('rateHz') } },
    ] },
  { id: 'rock-fall', kind: 'world', summary: 'Boulders and scree coming down', medium: 'earth-air', heardAtM: 1, stuffs: { rock: 'lava rock', scree: 'scree' }, causes: { rocksPerS: range(9, 1, 40, '1/s'), boulderM: range(0.35, 0.06, 2, 'm') }, source: FROM_CAUSES, parts: [
    { name: 'knocks', pulse: 'fall', law: 'strike', on: 'strike', shape: 'sphere', struck: 'rock', striker: 'rock', numbers: { restitution: 0.48, strikerKg: 520, speedMs: 3, beddingLoss: 0.01, pitchSpread: 0.5 }, follows: { sizeM: as('boulderM'), strikerRadiusM: as('boulderM'), strikerKg: byPower('boulderM', 0.35, 3), rateHz: as('rocksPerS') } },
    { name: 'scree', pulse: 'fall', law: 'roll', on: 'strike', shape: 'sphere', struck: 'scree', striker: 'scree', numbers: { speedMs: 2.5, touchM2: 4, durationS: 1.1, peakShare: 0.14 }, follows: { rateHz: as('rocksPerS') } },
  ] },
  { id: 'fire', kind: 'world', summary: 'A fire of wood', medium: 'earth-air', heardAtM: 1, causes: { widthM: range(0.8, 0.1, 10, 'm'), powerKw: range(80, 2, 5000, 'kW') }, source: 'PRIOR: the share of the heat of each voice of the fire that is heard. The puffing goes as the root of the width (Cetegen and Ahmed 1993).', parts: [
    { name: 'draught', law: 'turbulence', numbers: { peakHz: 95, soundShare: 4e-10, speedMs: 5, gustShare: 0.45, gustS: 0.6 }, follows: { heatKw: as('powerKw'), gustS: byPower('widthM', 0.8, 0.5) } },
    { name: 'sap', law: 'crackle', numbers: { rateHz: 22, pushS: 0.0005, riseS: 8e-5, outwardShare: 0.65, soundShare: 3.3e-12 }, follows: { rateHz: byPower('powerKw', 80, 0.35), heatKw: as('powerKw') } },
    { name: 'embers', law: 'foliage', numbers: { peakHz: 3200, soundShare: 3e-12, speedMs: 5, gustS: 0.8 }, follows: { heatKw: as('powerKw') } },
  ] },
  { id: 'ship-hull', kind: 'craft', summary: 'Drive and hull of a ship, heard in its cabin', medium: 'earth-air', heardAtM: 1, insideHull: true, stuffs: { hull: 'aluminium' }, causes: { throttle: range(0.7, 0, 1.2, 'of full'), turnsPerMinute: range(1800, 200, 9000, '1/min') }, source: LIKELY, parts: [
    { name: 'drive', law: 'cycle', numbers: { firingsPerTurn: 3, runoutTurns: 0.12, overtones: 9, ringsAtHz: 84, ringsInSolid: 1, sharpness: 3.8, rumbleShare: 0.35, loudPa: 0.09 }, follows: { throttle: as('throttle'), turnsPerMinute: as('turnsPerMinute') } },
    { name: 'creaks', law: 'rub', shape: 'plate', struck: 'hull', striker: 'hull', numbers: { sizeM: 0.8, thicknessM: 0.014, beddingLoss: 0.02, speedMs: 0.002, periodS: 6.5, jitter: 0.65, durationS: 0.85, phase: 0.2 }, follows: { loadN: as('throttle', 1200) } },
  ] },
  { id: 'rocket-air', kind: 'craft', summary: 'A rocket at work in air', medium: 'earth-air', heardAtM: 1, causes: { thrustN: range(2.4e6, 5e3, 7e7, 'N'), exhaustMs: range(3100, 1500, 5000, 'm/s'), nozzleM: range(1.5, 0.1, 6, 'm'), throttle: range(1, 0, 1.1, 'of full') }, source: 'Jet: NASA SP-8072. Crackle after Ffowcs Williams, Simson and Virchis 1975, its loudness against the jet PRIOR.', parts: [
    { name: 'jet', law: 'jet', numbers: { pumpHz: 720 }, follows: { thrustN: as('thrustN'), exhaustMs: as('exhaustMs'), nozzleM: as('nozzleM'), throttle: as('throttle') } },
    { name: 'crackle', law: 'crackle', numbers: { rateHz: 95, pushS: 0.0009, riseS: 1.2e-4, outwardShare: 0.92, loudPa: 25000 }, follows: { loudPa: byPower('thrustN', 2.4e6, 0.5) } },
  ] },
  { id: 'landing', kind: 'craft', summary: 'A craft that sets down on its jet', medium: 'earth-air', heardAtM: 1, stuffs: { leg: 'aluminium', ground: 'dune sand' }, causes: { thrustN: range(4e5, 5e3, 1e7, 'N'), massKg: range(25000, 500, 5e5, 'kg'), sinkMs: range(1, 0.1, 5, 'm/s') }, source: FROM_CAUSES, parts: [
    { name: 'jet', law: 'jet', numbers: { exhaustMs: 2800, nozzleM: 0.9, pumpHz: 640 }, follows: { thrustN: as('thrustN') } },
    { name: 'legs', law: 'strike', on: 'touchdown', shape: 'plate', struck: 'leg', striker: 'ground', numbers: { sizeM: 0.8, thicknessM: 0.025, beddingLoss: 0.03, strikerRadiusM: 0.4 }, follows: { strikerKg: as('massKg', 0.01), speedMs: as('sinkMs') } },
  ] },
  { id: 'insect-buzz', kind: 'animals', summary: 'Wings of a flying insect, by its mass', medium: 'earth-air', heardAtM: 1, causes: { bodyKg: range(1.2e-4, 5e-6, 0.01, 'kg') }, source: 'Beats by mass as in Byrne and others 1988, from memory; loudness from the weight the wings carry.', parts: [
    { name: 'wings', law: 'cycle', numbers: { pitchHz: 185, overtones: 10, overtoneSlope: 1.15, ringsAtHz: 560, sharpness: 2.4, rumbleShare: 0.08 }, follows: { pitchHz: byPower('bodyKg', 1.2e-4, -0.28), liftKg: as('bodyKg') }, ranges: { overtoneSlope: { min: 0.9, max: 1.5, unit: 'power' } } },
  ] },
  { id: 'insect-chirp', kind: 'animals', summary: 'An insect that draws a file over its wing', medium: 'earth-air', heardAtM: 1, stuffs: { wing: 'horn' }, causes: { bodyKg: range(6e-4, 5e-5, 0.015, 'kg') }, source: LIKELY, parts: [
    { name: 'file', law: 'rub', shape: 'plate', struck: 'wing', striker: 'wing', numbers: { sizeM: 0.003, thicknessM: 9e-5, speedMs: 0.6, periodS: 0.48, durationS: 0.12, soundShare: 0.01 }, follows: { sizeM: byPower('bodyKg', 6e-4, 0.33), loadKg: as('bodyKg') } },
  ] },
  { id: 'animal-call', kind: 'animals', summary: 'The call of an animal, by its mass', medium: 'earth-air', heardAtM: 1, causes: { bodyKg: range(45, 0.02, 6000, 'kg'), breath: range(0.2, 0.02, 0.9, 'of the voice'), open: range(0.55, 0, 1, 'of the mouth'), temper: range(0.5, 0, 1, 'excitement'), tractM: { ...range(0.17, 0.01, 2, 'm'), optional: true } }, source: `Folds and tract carry their sources. ${LIKELY}`, parts: [
    { name: 'voice', law: 'voice', on: 'call', numbers: { front: 0.45, glide: -0.14, periodS: 2.2, jitter: 0.46, loudPa: 0.06 }, follows: { bodyKg: as('bodyKg'), breath: as('breath'), open: as('open'), temper: as('temper'), tractM: as('tractM'), loudPa: byPower('bodyKg', 45, 0.35) }, ranges: { front: { min: 0.1, max: 0.9, unit: 'of the way' }, glide: { min: -0.3, max: 0.25, unit: 'of the pitch' } } },
  ] },
  { id: 'stone-knock', kind: 'world', summary: 'A plate of basalt knocked in dense carbon dioxide', medium: 'thick-co2', heardAtM: 1, stuffs: { plate: 'lava rock', hammer: 'lava rock' }, causes: { plateM: range(0.55, 0.15, 2.2, 'm'), knockMs: range(0.5, 0.05, 3, 'm/s'), everyS: range(1.8, 0.3, 12, 's') }, source: FROM_CAUSES, parts: [
    { name: 'plate', law: 'strike', on: 'strike', shape: 'plate', struck: 'plate', striker: 'hammer', numbers: { thicknessM: 0.045, beddingLoss: 0.003, strikerKg: 0.5, strikerRadiusM: 0.035, jitter: 0.08 }, follows: { sizeM: as('plateM'), speedMs: as('knockMs'), periodS: as('everyS') }, ranges: { thicknessM: { min: 0.02, max: 0.09, unit: 'm' } } },
  ] },
  { id: 'stone-chord', kind: 'world', summary: 'Three plates of basalt that hang together, struck in dense carbon dioxide', medium: 'thick-co2', heardAtM: 1, stuffs: { plate: 'lava rock', hammer: 'lava rock' }, causes: { plateM: range(0.62, 0.2, 2.2, 'm'), knockMs: range(0.5, 0.05, 3, 'm/s'), everyS: range(2.6, 0.5, 12, 's') }, source: FROM_CAUSES, parts: [
    { name: 'plates', law: 'strike', on: 'strike', shape: 'plate', struck: 'plate', striker: 'hammer', numbers: { thicknessM: 0.038, chordCount: 3, modeCount: 3, beddingLoss: 0.002, strikerKg: 0.5, strikerRadiusM: 0.035, jitter: 0.05 }, follows: { sizeM: as('plateM'), speedMs: as('knockMs'), periodS: as('everyS') }, ranges: { thicknessM: { min: 0.02, max: 0.07, unit: 'm' } } },
  ] },
  { id: 'stone-step', kind: 'world', summary: 'Heavy stone set down on basalt in dense carbon dioxide', medium: 'thick-co2', heardAtM: 1, stuffs: { ground: 'lava rock', foot: 'lava rock', grit: 'gravel' }, causes: { weightKg: range(1600, 200, 6000, 'kg'), strideS: range(0.9, 0.35, 3, 's') }, source: FROM_CAUSES, parts: [
    { name: 'foot', law: 'strike', on: 'step', shape: 'ground', struck: 'ground', striker: 'foot', numbers: { strikerRadiusM: 0.12, speedMs: 0.05 }, follows: { strikerKg: as('weightKg', 0.05), periodS: as('strideS') } },
    { name: 'grit', law: 'tread', on: 'step', struck: 'grit', numbers: { footM: 0.2 }, follows: { loadKg: as('weightKg', 0.25), periodS: as('strideS'), stanceS: as('strideS', 0.65) } },
  ] },
];

export const SOUND_RECORDS: ReadonlyMap<string, SoundRecord> = new Map(LIST.map(r => [r.id, r]));
