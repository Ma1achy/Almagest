import type { CameraState, FlightFrames } from '../core/camera';
import type { Bands } from '../core/bands';
import type { BodyScene } from '../engine/body/scene';
import type { BodyFrame } from '../engine/body/body-frame';
import type { SavedWorldView } from '../session/world-face';
import type { CommandEnv } from './commands';
import type { Slot } from './controls/actions';
import type { Device } from './controls/inputs';
import type { Pilot, Flown, moveOf, moves } from './controls/pilot';
import type { Digicam, Dir, Duty, Page } from './digicam';
import type { LandReading } from './land-reading';
import type { albumLines, Picture, Row } from './rows';
import type { V3 } from './travel';

export interface Taken { file: Blob; view: SavedWorldView; eye: V3 }

export interface PageTools {
  gotoTarget(target: string): { ok: boolean; text: string };
  teleport(x: number, y: number, z: number): string;
  setClock(text: string): string;
  setView(text: string): { ok: boolean; text: string };
  snapshot(env: CommandEnv, id: string, json: boolean): Promise<string>;
  clearView(env: CommandEnv): void;
  pixel(args: string): Promise<string>;
  openProof(menu: Digicam): Promise<void>;
  forgetPreview(): void;
  warmRow(row?: Row): void;
  bodyFrame(scene: BodyScene, camera: CameraState, frames: FlightFrames, bands: Bands): BodyFrame;
  readonly land: LandReading | undefined;
  readonly poolStats: object | null | undefined;
}

export interface PageActions {
  albumLines: typeof albumLines;
  deviceRow(menu: Digicam): Row;
  editTabNames(): string[];
  engineRows(menu: Digicam): Row[];
  fromControls(menu: Digicam, ids: string[]): Row[];
  nextDevice(menu: Digicam, step: number): void;
  pageRows(menu: Digicam, page: Page): Row[];
  pathRow(menu: Digicam): Row;
  pictureRows(menu: Digicam, picture: Picture): Row[];
  programRow(menu: Digicam): Row;
  sceneRows(menu: Digicam): Row[];
  shareRows(menu: Digicam, picture: Picture): Row[];
  aimAt(menu: Digicam, at: [number, number]): boolean;
  albumStep(menu: Digicam, row: number, step: number): number | null;
  awaitInput(menu: Digicam, slot: Slot, device: Device): void;
  comeDown(menu: Digicam): void;
  drawAgain(menu: Digicam, picture: Picture): Promise<void>;
  engineDeeds(menu: Digicam): Record<Dir, Duty>;
  goAim(menu: Digicam): void;
  goPick(menu: Digicam): void;
  jumpToPicture(menu: Digicam): void;
  makePilot(flown: Flown, camera: () => CameraState): Pilot;
  moveOf: typeof moveOf;
  moves: typeof moves;
  openPicture(menu: Digicam, view: SavedWorldView, jump?: boolean, fades?: boolean): void;
  pointAt(menu: Digicam, at: [number, number]): void;
  runCommand(menu: Digicam, line: string): Promise<string>;
  savePicture(menu: Digicam): Promise<void>;
  shoot(menu: Digicam, bookmark?: boolean): Promise<void>;
  toggleMap(menu: Digicam): void;
  turnLeaf(menu: Digicam, step: number): void;
}
