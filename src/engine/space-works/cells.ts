import type { Frame } from '../../core/camera/frames';
import type { StarSystem } from '../../universe/systems/record';
import type { SystemSpaceWorks, SwarmShellLevelSummary, EvaluatedGreatWork, EvaluatedStationWork } from '../../makers/space-works';
import type { Cell, WorldLevel } from '../level/world';

export interface SpaceWorksCostReport {
  readonly itemsByLevel: Readonly<Record<string, number>>;
  readonly totalItems: number;
  readonly trianglesEmitted: number;
  readonly linesEmitted: number;
  readonly marksEmitted: number;
  readonly estimatedBytesPerItem: number;
}

export interface SpaceWorksLevelContext {
  readonly systemFrame: Frame;
  readonly system: StarSystem;
  readonly works: SystemSpaceWorks;
}

export interface SpaceSystemCell extends Cell {
  readonly kind: 'system';
  readonly context: SpaceWorksLevelContext;
}

export interface SpaceSwarmShellCell extends Cell {
  readonly kind: 'swarm-shell';
  readonly context: SpaceWorksLevelContext;
  readonly shellSummary: SwarmShellLevelSummary;
  readonly swarm: EvaluatedGreatWork;
}

export interface SpaceWorkMarkCell extends Cell {
  readonly kind: 'work-mark';
  readonly context: SpaceWorksLevelContext;
  readonly station: EvaluatedStationWork;
}

export interface SpaceWorkBoxCell extends Cell {
  readonly kind: 'work-box';
  readonly context: SpaceWorksLevelContext;
  readonly station: EvaluatedStationWork;
}

export interface SpaceWorkPartsCell extends Cell {
  readonly kind: 'work-parts';
  readonly context: SpaceWorksLevelContext;
  readonly station: EvaluatedStationWork;
}

export interface SpaceWorksWorldLevels {
  readonly levels: {
    readonly 'space-works-system': WorldLevel<SpaceSystemCell>;
    readonly 'space-works-swarm-shell': WorldLevel<SpaceSwarmShellCell, SpaceSystemCell>;
    readonly 'space-works-work-mark': WorldLevel<SpaceWorkMarkCell, SpaceSystemCell>;
    readonly 'space-works-work-box': WorldLevel<SpaceWorkBoxCell, SpaceWorkMarkCell>;
    readonly 'space-works-work-parts': WorldLevel<SpaceWorkPartsCell, SpaceWorkBoxCell>;
  };
  costReport(): SpaceWorksCostReport;
  resetCost(): void;
}
