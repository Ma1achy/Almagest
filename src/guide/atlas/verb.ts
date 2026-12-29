import { failed, succeeded, type Result } from '../../core/result';
import { laidDraw } from '../../core/random/placed';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { makeSystem } from '../../universe/systems/make';
import type { StarSystem } from '../../universe/systems/record';
import { RE } from './laws';
import { atlasOn, landedOn, type Met } from './meet';
import { all, type World } from './record';
import { missing } from './world';

const usage = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say } as const);

function told({ world: w, land, gravityMS2 }: Met) {
  return {
    world: w.id,
    name: w.name,
    title: w.title,
    land: { radiusM: w.body.radius * RE, gravityMS2, warmthK: land.warmth, pressurePa: land.pressure, seaShare: land.water, ground: w.ground, sky: w.sky },
    life: w.life,
    people: w.people,
  };
}

function meetings(ask: VerbAsk, wanted: string | undefined, tries = 4000) {
  for (let k = 0; k < tries; k++) {
    const system: StarSystem = makeSystem({ seed: Math.floor(laidDraw(ask.seed, 'meet', k) * 1e9), mass: 0.15 + 1.25 * laidDraw(ask.seed, 'meet-mass', k), age: 4.6, metals: 0 });
    for (const body of system.bodies) {
      const met = atlasOn(system, body, ask.how);
      if (met && (!wanted || met.world.id === wanted)) return { system: system.spec.seed, starMassSun: system.spec.mass, body: body.id, tried: k + 1, ...told(met) };
    }
  }
  return null;
}

const row = (w: World) => ({ id: w.id, name: w.name, group: w.group, honesty: w.honesty, ball: !missing(w), life: !!w.life, people: !!w.people });

export async function atlasVerb(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [action = 'list', first] = ask.args;
  switch (action) {
    case 'list': {
      const worlds = all().map(row);
      return succeeded({ count: worlds.length, met: worlds.filter(w => w.ball).length, worlds });
    }
    case 'page': {
      const world = all().find(w => w.id === first);
      if (!world) return failed({ kind: 'nothing-there', address: first ?? '', what: 'atlas world' });
      const why = missing(world);
      if (why) return failed({ kind: 'part-not-in-yet', what: `a place for ${world.name}: ${why}` });
      return succeeded(told(landedOn(world, ask.how)));
    }
    case 'on': {
      const system = ask.system;
      if (!system) return usage('Visit a star first with go star');
      const found = system.bodies.filter(b => !first || b.id === first).flatMap(body => {
        const met = atlasOn(system, body, ask.how);
        return met ? [{ body: body.id, why: `${met.world.name} fits this world, and the world's own seed drew it.`, ...told(met) }] : [];
      });
      return succeeded({ count: found.length, found });
    }
    case 'meet': {
      const met = meetings(ask, first);
      return met ? succeeded(met) : failed({ kind: 'nothing-there', address: first ?? 'numbered systems', what: 'atlas world met in 4000 systems' });
    }
    default:
      return usage('Use atlas list|page <world>|on [body]|meet [world]');
  }
}
