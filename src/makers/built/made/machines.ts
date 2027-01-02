import { failed, succeeded } from '../../../core/result';
import type { Answer, Face, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { runMachine } from '../../life/alien/machines/run';
import type { Machine, MachineJob, Machines, MachineSite } from './gives';

export async function openMachines(take: Take, { seed }: UniverseAsked): Promise<Face<Machines>> {
  return { async of(asked): Promise<Answer<Machines>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) {
      return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for a machine' });
    }
    const { galaxy, star, body } = parts.value;
    const world = { address: placeKey({ galaxy, star, body }), moment: asked.moment };
    const materials = await take('substances');
    if (!materials.ok) return materials;
    const substances = await materials.value.of(world);
    if (!substances.ok) return substances;
    const places = await take('machine-sites');
    const sites = places.ok ? await places.value.of(world) : places;
    const make = (address: string, job: MachineJob): Answer<Machine> =>
      runMachine(seed, { address, moment: asked.moment }, job, substances.value);
    const installed = ({ address, job, placement }: MachineSite): Answer<Machine> => {
      const machine = make(address, job);
      return machine.ok && placement ? succeeded({ ...machine.value, placement }) : machine;
    };
    return succeeded({
      one: address => {
        if (!sites.ok) return sites;
        const site = sites.value.one(address);
        return site.ok ? installed(site.value) : site;
      },
      commission: job => make(asked.address, job),
      near: (spot, radiusM, most) => {
        if (!sites.ok) return sites;
        const found = sites.value.near(spot, radiusM, most);
        if (!found.ok) return found;
        const machines = [];
        for (const site of found.value) {
          const machine = installed(site);
          if (!machine.ok) return machine;
          machines.push({ address: site.address, machine: machine.value });
        }
        return succeeded(machines);
      },
    });
  } };
}
