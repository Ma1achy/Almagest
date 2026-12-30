import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'vehicles',
  name: 'Vehicles',
  ticket: 'vehicles',
  onlyWith: 'peoples',
  reads: ['vehicles', 'networks', 'peoples', 'substances', 'weather', 'waters'],
  gives: { vehicles: { from: ['networks', 'peoples', 'substances', 'weather', 'waters'],
    open: (take, universe) => import('../../../engine/simulate/ways/vehicle/index').then(module => module.openVehicles(take, universe.seed)),
  } },
  fields: { open: async () => {
    const { vehicleFields } = await import('../../../engine/simulate/ways/vehicle/fields');
    const { thicknessField } = await import('./inspection');
    return [...vehicleFields, thicknessField] as const;
  } },
  doctor: async (ask, take) => {
    const { vehicleDoctor } = await import('../../../engine/simulate/ways/vehicle/verb');
    const traffic = await vehicleDoctor(ask, take);
    if (!ask.address || !take || traffic?.state !== 'healthy') return traffic;
    const { placeParts } = await import('../../../universe/address/place-key');
    const place = placeParts(ask.address);
    if (!place.ok) return { of: 'Vehicles', state: 'fails', says: 'Give a vehicle or world address.' };
    if (!place.value.thing) return traffic;
    const { inspectFittings } = await import('./inspection');
    const fit = await inspectFittings({ address: ask.address, moment: ask.moment }, take);
    const next = 'vehicle fit ' + ask.address;
    if (!fit.ok) {
      const fault = fit.error;
      if (fault.kind === 'nothing-there') return { ...traffic, says: traffic.says + ' No vehicle here at this date.' };
      if (fault.kind === 'outside-law') return { of: 'Vehicles', state: 'fails', says: fault.says, next };
      return { of: 'Vehicles', state: 'late', says: fault.kind === 'part-not-in-yet' ? 'Not in yet — ' + fault.what : fault.kind, next };
    }
    const { age, parts } = fit.value;
    return { ...traffic, next, says: traffic.says + ' ' + parts.length + ' fittings, ' + age.state + ', ' +
      age.bearingThicknessM + ' m remaining.' };
  },
  verbs: [{
    name: 'vehicle', calculates: true, words: 'bases|plans|fit ADDRESS|why ADDRESS|traffic [ADDRESS]|flow ADDRESS LAT LON',
    inputs: 'action? address? latitude?:number:deg longitude?:number:deg',
    actions: { plans: [0, 0], fit: [1, 1], bases: [0, 0], why: [1, 1], traffic: [0, 1], flow: [3, 3] },
    help: 'List plans. Fit reads parts and remaining thickness in metres. Read a vehicle’s cause, load in kg, speed in m/s, power in W, and range and draught in m. Flow reads lights and carriers at a cell size.',
    checks: [{ holds: ({ args, flags }) => args[0] !== 'flow' || Number(flags.cell) > 0, say: 'Give a positive --cell in metres.' }],
    flags: { cell: 'cell size in metres' }, needs: 'peoples in this universe (open --change peoples=1)', example: 'vehicle bases',
    answer: async ask => {
      if (ask.args[0] === 'plans') return { ok: true, value: (await import('../kit/plans')).plans };
      if (ask.args[0] === 'fit') {
        const address = ask.args[1];
        if (!address) return { ok: false, error: { kind: 'usage', say: 'Give the address of a vehicle.' } };
        const { inspectFittings } = await import('./inspection');
        return inspectFittings({ address, moment: ask.moment }, ask.take);
      }
      return (await import('../../../engine/simulate/ways/vehicle/verb')).vehicleVerb(ask);
    },
  }],
} satisfies Plug;
