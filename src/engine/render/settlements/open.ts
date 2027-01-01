import type { OpenWorld, WorldHost } from '../level/open-world';
import { atBody, bodyFaceFault, noBodyPlan } from './at-body';
import { makeSettlementLevels } from './levels';
import { plottedBuildings, PLOT_BUILDING } from './building';
import { crossings, CROSSINGS } from './routes/crossing';
import { regionRoutes } from './routes';
import { succeeded } from '../../../core/result';
import { LevelPassing, passing } from '../level/passing';
import type { Cell, WorldLevel } from '../level/world';

export async function openSettlements(host: WorldHost): Promise<OpenWorld> {
  const taken = await host.take('peoples');
  if (!taken.ok) return bodyFaceFault(taken.error);
  const buildingsFace = await host.take('buildings');
  const groundFace = await host.take('ground');
  const buildings = buildingsFace.ok ? plottedBuildings(buildingsFace.value, () => host.wake()) : undefined;
  const crossingFaults: string[] = [], passes = new LevelPassing(() => host.wake());
  const bridges = crossings(crossingFaults);
  let land = false;
  const routes = regionRoutes(() => host.wake());
  const mounted = atBody(host, taken.value, async (people, asked) => {
    const world = await noBodyPlan(people.world?.({ survey: true }), 'dated settlement plans');
    if (!world.ok) return world;
    const ground = groundFace.ok ? await groundFace.value.of(asked) : groundFace;
    return succeeded({ world: world.value, ground, routed: routes.forWorld(world.value, people) });
  },
    (made, body) => ({ ...made, bodyFrame: body.own!, showLand: () => land }),
    ['settlements/world'], contexts => makeSettlementLevels(contexts, buildings !== undefined).levels);
  return {
    roots: mounted.roots,
    levels: ask => passing({ ...mounted.levels(ask), [CROSSINGS]: bridges, ...buildings && { [PLOT_BUILDING]: buildings.level } } as Readonly<Record<string, WorldLevel<Cell>>>, passes),
    get late() { return [...mounted.late ?? [], ...buildings?.late ?? [], ...routes.late]; },
    get faults() {
      const refused = buildingsFace.ok ? [] : bodyFaceFault(buildingsFace.error).faults ?? [];
      return [...mounted.faults ?? [], ...buildings?.faults ?? [], ...crossingFaults, ...routes.faults, ...refused];
    },
    begin(request) {
      land = request.debug.system === 'settlements/land';
      mounted.begin?.(request);
      buildings?.begin();
      routes.begin();
      crossingFaults.length = 0;
    },
  };
}
