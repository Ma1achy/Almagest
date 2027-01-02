import type { FilmId } from '../../../makers/cosmos/galaxy/spectrum/film-device';
import type { CameraStageSwitches } from '../camera/capture/records';
import { ChainFrameHost } from '../camera/hosts.gpu';
import type { PicturePart } from '../frame/guests';
import type { FlatFrame } from '../frame/hosts';
import type { Lease } from '../gpu/context.gpu';
import { FilmPass } from './pass.gpu';
import { instrumentFromFilmId, type FilmRecordOptions } from './record';

export class FilmHost extends ChainFrameHost {
  readonly name = 'film' as const;
  private lastSize = { width: 0, height: 0 };

  constructor(
    device: GPUDevice,
    stockId: FilmId = 'portra',
    options: FilmRecordOptions = {},
    stages: CameraStageSwitches = {},
  ) {
    super(device, instrumentFromFilmId(stockId, options), stages);
  }

  get stockId(): FilmId { return this.instrument.medium.kind === 'film' ? this.instrument.medium.stockId : 'portra'; }

  prepare(frame: FlatFrame): boolean {
    const { width, height } = frame.camera;
    this.lastSize = { width, height };
    return width > 0 && height > 0;
  }

  override draw(_frame: FlatFrame): boolean {
    return this.lastSize.width > 0 && this.lastSize.height > 0;
  }
}

export async function openFilmHost(
  lease: Lease,
  stockId: FilmId = 'portra',
  options: FilmRecordOptions = {},
  stages: CameraStageSwitches = {},
): Promise<FilmHost> {
  await FilmPass.loadFilm(stockId);
  return new FilmHost(lease.device, stockId, options, stages);
}

export function filmPicturePart(
  stockId: FilmId = 'portra',
  options: FilmRecordOptions = {},
  stages: CameraStageSwitches = {},
): PicturePart {
  return { name: 'Film camera', host: 'film', open: lease => openFilmHost(lease, stockId, options, stages) };
}
