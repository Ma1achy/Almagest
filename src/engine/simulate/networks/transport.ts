import { failed, succeeded } from '../../../core/result';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { WorldInfrastructure } from '../../../makers/built/networks/grow/world';
import { MOVER_SPECS } from '../../../makers/built/settlements/records';
import type { RouteSegment } from '../../../makers/built/settlements/routes';
import { YEAR_TICKS } from '../../../makers/built/settlements/units';
import type { CommissionOffer, FreightMovement, TransferStation, VehicleCommission, VehicleWorks } from '../../../makers/built/vehicles/gives';
import type { StationKind } from '../../../makers/built/vehicles/record';
import type { VehicleWay } from '../../../makers/built/ways/vehicle-way';
import type { Answer } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';

type Corridor = VehicleWorks['corridors'][number];

function corridor(id: string, route: RouteSegment): Answer<Corridor> {
  const { waySurvey, vehicleSurvey } = route;
  if (!waySurvey || !vehicleSurvey) return failed({ kind: 'part-not-in-yet', what: 'lane clearance and load limits along ' + id });
  const { medium, lanesPerDirection, sweptClearanceM, minBearingPa, maxGradeTan, minWaterDepthM } = vehicleSurvey;
  if (!(Number.isSafeInteger(lanesPerDirection) && lanesPerDirection > 0 && sweptClearanceM > 0 && Number.isFinite(sweptClearanceM))) {
    return failed({ kind: 'outside-law', law: 'vehicle lanes', says: 'Give a positive lane count and finite swept clearance in metres.' });
  }
  const wet = medium === 'water' || medium === 'underwater';
  if (wet ? minWaterDepthM === undefined : minBearingPa === undefined || maxGradeTan === undefined) {
    return failed({ kind: 'part-not-in-yet', what: wet ? 'channel sounding along ' + id : 'bearing pressure and grade along ' + id });
  }
  const way: VehicleWay = { ...vehicleSurvey, id, way: waySurvey, halfWidthM: route.widthM / 2 };
  return succeeded({ ...way, from: route.fromAddress, to: route.toAddress });
}

function stationForMedium(medium: Corridor['medium']): StationKind {
  if (medium === 'rail') return 'station';
  if (medium === 'water' || medium === 'underwater') return 'port';
  return 'yard';
}

function headingOf(corridorItem: Corridor): Vec3 {
  const knots = corridorItem.way.knots;
  if (knots.length >= 2) {
    const a = knots[0]!.positionM;
    const b = knots[1]!.positionM;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    if (dx * dx + dy * dy + dz * dz > 1e-9) return [dx, dy, dz];
  }
  return [0, 1, 0];
}

function deriveCorridorCommission(
  world: WorldInfrastructure,
  route: RouteSegment,
  corridorItem: Corridor,
  workshopAddress: string,
  index: number,
): { readonly commission: VehicleCommission; readonly freight: FreightMovement } | null {
  const bodyParts = placeParts(world.bodyAddress);
  if (!bodyParts.ok || !bodyParts.value.body) return null;
  const { snapshot, record, causes } = world.worldCiv;
  const { active } = snapshot.development;
  const { environment, body } = record.baseRecord;
  const medium = corridorItem.medium;
  const laneWidthM = corridorItem.halfWidthM * (corridorItem.singleTrack ? 2 : 1) / corridorItem.lanesPerDirection;
  const maxWidthM = Math.min(3.4, laneWidthM * 0.85);
  const maxHeightM = Math.min(3.8, corridorItem.sweptClearanceM * 0.88);
  if (maxWidthM <= body.doorWidthM + 0.1 || maxHeightM <= body.doorHeightM + 0.1) return null;

  const isRail = medium === 'rail';
  const isWater = medium === 'water';
  if (!isRail && !isWater && medium !== 'ground') return null;

  const gradeTan = corridorItem.maxGradeTan ?? 0;
  // source: Coulomb dry tyre/wheel-on-rail adhesion limits (dry road ~0.65, steel rail ~0.18).
  const traction = isRail ? 0.18 : 0.65;
  const rollingResistance = isRail ? 0.004 : 0.018;
  const drivenShare = isRail ? 0.75 : 0.85;
  if (!isWater && gradeTan > traction * drivenShare - rollingResistance - 1e-4) return null;

  const useSteel = snapshot.craft.steel >= 0.45;
  const useIron = !useSteel && snapshot.craft.iron >= 0.35;
  const material = useSteel
    ? { id: 'steel', thicknessM: 0.012, allowableStressPa: 2.5e8, lossMPerS: 1e-11 }
    : useIron
      ? { id: 'iron', thicknessM: 0.015, allowableStressPa: 1.5e8, lossMPerS: 2e-11 }
      : { id: 'oak timber', thicknessM: 0.03, allowableStressPa: 4e7, lossMPerS: 5e-11 };

  const spec = MOVER_SPECS[route.mover];
  const distanceM = Math.max(100, corridorItem.way.totalDistanceM * 1.15);
  const moment = snapshot.moment;
  const powered = active.has('steam') || active.has('electric');
  const cargoKg = isRail ? 2400 : isWater ? 1200 : powered ? 600 : 240;
  const cargoM3 = cargoKg / 500;
  const cruiseMps = isRail
    ? Math.min(14, spec.speedMs)
    : isWater
      ? Math.min(3.5, spec.speedMs)
      : powered
        ? Math.min(10, Math.max(4, spec.speedMs))
        : Math.max(1.0, spec.speedMs);
  const bearingPa = corridorItem.minBearingPa ?? 60_000;
  const estMassKg = cargoKg + body.massKg + (isRail ? 1600 : powered ? 650 : 320);
  const wheelCount = isRail ? 8 : 4;
  const contactM2 = Math.min(0.6, Math.max(0.06, (estMassKg * causes.gravityMs2) / (0.55 * bearingPa * wheelCount)));

  const offer: CommissionOffer = isWater
    ? {
        id: workshopAddress,
        since: moment,
        craft: { material, maxLengthM: 12, maxWidthM, maxHeightM, cargoHeightM: 1.2, otherDryMassKg: 140, lampInputW: 12 },
        support: { kind: 'hull', endWidthShare: 0.4, freeboardM: 0.5 },
        drive: {
          kind: powered ? 'steam' : 'muscle',
          dryKg: powered ? 180 : 30,
          storesKg: powered ? 120 : 20,
          dragAreaM2: 1.8,
          energyJ: powered ? 3e9 : 5e8,
          efficiency: powered ? 0.16 : 0.24,
          inputLimitW: powered ? 90_000 : 4000,
          maxHeatW: powered ? 80_000 : 3500,
          maxThrustN: powered ? 16_000 : 2500,
        },
      }
    : {
        id: workshopAddress,
        since: moment,
        craft: {
          material,
          maxLengthM: isRail ? 12 : 7.5,
          maxWidthM,
          maxHeightM,
          cargoHeightM: Math.min(1.2, maxHeightM - 0.5),
          otherDryMassKg: isRail ? 280 : 75,
          lampInputW: powered ? 16 : 4,
        },
        support: { kind: 'wheel', count: wheelCount, contactM2, radiusM: isRail ? 0.65 : 0.55, rollingResistance, drivenShare },
        drive: isRail
          ? { kind: 'steam', dryKg: 520, storesKg: 320, dragAreaM2: 2.8, energyJ: 1.2e10, efficiency: 0.14, inputLimitW: 480_000, maxHeatW: 440_000, maxThrustN: 70_000 }
          : powered
            ? { kind: active.has('electric') ? 'engine' : 'steam', dryKg: 120, storesKg: 80, dragAreaM2: 1.6, energyJ: 3.2e9, efficiency: active.has('electric') ? 0.3 : 0.15, inputLimitW: 110_000, maxHeatW: 98_000, maxThrustN: 24_000 }
            : { kind: 'beast', dryKg: 35, storesKg: 25, dragAreaM2: 1.2, energyJ: 6e8, efficiency: 0.25, inputLimitW: 5500, maxHeatW: 4800, maxThrustN: 7500 },
      };

  const carrierAddress = placeKey({ ...bodyParts.value, thing: `carrier/${route.id}-${index}` });
  const freightAddress = placeKey({ ...bodyParts.value, thing: `freight/${route.id}-${index}` });
  const spotDir = corridorItem.way.knots[0]?.dir ?? [1, 0, 0];
  const commission: VehicleCommission = {
    address: carrierAddress,
    station: corridorItem.from,
    mission: { medium, cruiseMps, distanceM, cargoKg, cargoM3, occupants: 1 },
    spot: { direction: [...spotDir], cellM: Math.max(10, corridorItem.halfWidthM * 2) },
    heading: headingOf(corridorItem),
    conditions: {
      airBreathable: environment.medium === 'air',
      waterBreathable: environment.medium === 'water',
      ...(!isWater && { ground: { gradeTan, bearingPa, traction, rail: isRail } }),
    },
    offers: [offer],
    history: {
      built: moment,
      minimumThicknessM: material.thicknessM * 0.5,
      exposure: [{ from: moment, until: moment + YEAR_TICKS, materialLossMultiplier: 1, growthCoverPerS: 0, wearMPerS: 0 }],
      events: [],
    },
  };
  const loadKg = Math.max(25, Math.min(cargoKg, Math.round(route.traffic * 400)));
  const freight: FreightMovement = {
    address: freightAddress,
    from: corridorItem.from,
    to: corridorItem.to,
    freightKg: loadKg,
    notBefore: moment,
    way: corridorItem.id,
    direction: 1,
    lane: 0,
    gapM: 2,
    available: [carrierAddress],
  };
  return { commission, freight };
}

export function vehicleWorks(world: WorldInfrastructure): Answer<VehicleWorks> {
  const stations: TransferStation[] = [];
  const stationKindsByTown = new Map<string, Set<StationKind>>();
  const workshopByTown = new Map<string, string>();
  const corridors: Corridor[] = [];
  const corridorRoutes: { readonly route: RouteSegment; readonly corridor: Corridor }[] = [];
  const commissions: VehicleWorks['commissions'][number][] = [];
  const freight: VehicleWorks['freight'][number][] = [];
  const crossings: VehicleWorks['crossings'][number][] = [];
  for (const { towns } of world.regions) for (const { town } of towns) {
    const kinds = new Set<StationKind>();
    for (const work of town.works) {
      if (work.kind === 'quay') kinds.add('port');
      if (work.kind === 'station') kinds.add('station');
      if (work.kind === 'warehouse') kinds.add('yard');
    }
    if (town.squares?.some(sq => sq.kind === 'market')) kinds.add('yard');
    for (const plot of town.plots) {
      if (plot.use === 'market' || plot.use === 'work-factory' || plot.use === 'work-smith' || plot.use === 'home-shop') {
        kinds.add('yard');
      }
      if ((plot.use === 'work-factory' || plot.use === 'work-smith') && !workshopByTown.has(town.address)) {
        workshopByTown.set(town.address, plot.id);
      }
      if (plot.commissions) commissions.push(...plot.commissions);
    }
    if (kinds.size) {
      stationKindsByTown.set(town.address, kinds);
      stations.push({ address: town.address, kinds: [...kinds] });
    }
  }
  const registered = new Set(stations.map(station => station.address));
  for (const region of world.worldCiv.regions) {
    const parts = placeParts(region.regionAddress);
    if (!parts.ok || !parts.value.thing) return failed({ kind: 'outside-law', law: 'vehicle region', says: 'Address the surveyed region on its world.' });
    for (const route of region.routes.routes) {
      if (route.kind === 'wire' || route.mover === 'foot') continue;
      const id = placeKey({ ...parts.value, thing: parts.value.thing + '/' + route.id });
      const measured = corridor(id, route);
      if (!measured.ok) return measured;
      if (!registered.has(route.fromAddress) || !registered.has(route.toAddress)) {
        return failed({ kind: 'part-not-in-yet', what: 'transfer stations at both ends of ' + id });
      }
      corridors.push(measured.value);
      corridorRoutes.push({ route, corridor: measured.value });
      if (route.freight) freight.push(...route.freight);
      if (route.crossings) crossings.push(...route.crossings);
    }
  }
  if (!corridors.length) {
    const missing = world.worldCiv.regions.flatMap(region => region.routes.missing).find(route => route.fault);
    if (missing?.fault) return failed(missing.fault);
    return failed({ kind: 'nothing-there', address: world.bodyAddress, what: 'a surveyed vehicle route' });
  }
  if (!commissions.length && world.worldCiv.snapshot?.alive && world.worldCiv.record && world.worldCiv.causes) {
    const fallbackWorkshop = workshopByTown.values().next().value;
    if (fallbackWorkshop) {
      for (const [index, entry] of corridorRoutes.entries()) {
        const needed = stationForMedium(entry.corridor.medium);
        const fromKinds = stationKindsByTown.get(entry.corridor.from);
        const toKinds = stationKindsByTown.get(entry.corridor.to);
        if (!fromKinds?.has(needed) || !toKinds?.has(needed)) continue;
        const shop = workshopByTown.get(entry.corridor.from) ?? workshopByTown.get(entry.corridor.to) ?? fallbackWorkshop;
        const derived = deriveCorridorCommission(world, entry.route, entry.corridor, shop, index);
        if (!derived) continue;
        commissions.push(derived.commission);
        freight.push(derived.freight);
      }
    }
  }
  if (!commissions.length) return failed({ kind: 'part-not-in-yet', what: 'dated vehicle orders and workshop offers' });
  return succeeded({ stations, corridors, commissions, freight, crossings });
}
