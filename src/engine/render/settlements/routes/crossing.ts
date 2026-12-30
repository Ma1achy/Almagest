import { byName } from '../../../../core/random/chain';
import { succeeded } from '../../../../core/result';
import type { CrossingWork } from '../../../../makers/built/settlements/routes';
import { crossingMesh, fitCrossing } from '../../../../makers/built/towns/settlements/crossing';
import { answerWords } from '../../../simulate/settlements/face-fault';
import type { WorldLevel } from '../../level/world';
import { localPointToBody3, localToSphereDir, makeBodyTangentFrame } from '../draw';
import { drawLaid } from '../laid';
import type { PeopleRegionCell } from '../levels';
import { distanceToPointM, eyeInBodyFrame } from '../region';

export const CROSSINGS = 'settlements/bridges';
interface CrossingCell extends PeopleRegionCell { readonly work: CrossingWork }

export const crossings = (faults: string[]): WorldLevel<CrossingCell, PeopleRegionCell> => ({
  *here(parent) {
    const { context } = parent;
    const region = context.routed ? context.routed(parent.region, false) : parent.region;
    if (!region) return;
    for (const work of region.routes.works) {
      if (work.kind === 'bridge' && work.builtYear <= context.world.snapshot.elapsedYears)
        yield { ...parent, address: work.id, work, region };
    }
  },
  size({ context, region, work }, eye) {
    const tangent = makeBodyTangentFrame(0, region.centreDir, context.world.causes.radiusM);
    const position = localPointToBody3(tangent, work.at, work.deckElevationM);
    return { distanceM: distanceToPointM(eyeInBodyFrame(eye, context.bodyFrame), position), radiusM: work.spanM, errorM: 0 };
  },
  children: () => [],
  flat({ context, region, work }, eye, scene, radiusPx) {
    const ground = context.ground;
    if (!ground) {
      faults.push('Not in yet. Bridge abutments need ground at ' + work.id);
      return;
    }
    if (!ground.ok) {
      faults.push(work.id + ' ' + answerWords(ground.error));
      return;
    }
    const route = region.routes.routes.find(entry => entry.id === work.routeId);
    if (!route) {
      faults.push('Not in yet. The route across ' + work.id);
      return;
    }
    const cellM = work.spanM / radiusPx;
    const { radiusM } = ground.value;
    const fit = fitCrossing(work, route, ([eastM, northM]) => {
      const direction = localToSphereDir(region.centreDir, eastM, northM, radiusM);
      const height = ground.value.at({ direction: [...direction], cellM });
      return height.ok ? succeeded(height.value.heightM) : height;
    });
    if (!fit.ok) {
      faults.push(work.id + ' ' + answerWords(fit.error));
      return;
    }
    const seed = byName(eye.seed ?? context.world.causes.universeSeed, 'individual', work.id);
    const tangent = makeBodyTangentFrame(scene.space(context.bodyFrame), region.centreDir, radiusM);
    drawLaid(scene, tangent, fit.value.frame, crossingMesh(fit.value, seed, cellM));
  },
});
