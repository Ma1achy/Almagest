export type PopCause = 'mark-travel' | 'level-pop' | 'late-arrival' | 'still-drift' | 'shimmer' | 'hole';

export interface PopFinding {
  readonly frame: number;
  readonly pixel: readonly [number, number];
  readonly place: string;
  readonly level: string;
  readonly size: number;
  readonly cause: PopCause;
}

export interface CameraSnapshot {
  readonly eyeMpc: readonly [number, number, number];
  readonly right: readonly [number, number, number];
  readonly down: readonly [number, number, number];
  readonly back: readonly [number, number, number];
  readonly focalPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface ProjectedMark {
  readonly id?: string;
  readonly place: string;
  readonly level: string;
  readonly worldMpc: readonly [number, number, number];
  readonly screenPx: readonly [number, number];
  readonly depthMpc: number;
  readonly light: number;
  readonly radiusPx: number;
}

export interface PictureGrid {
  readonly width: number;
  readonly height: number;
  readonly values: Float64Array;
  readonly place: string;
  readonly level: string;
}

export interface PopOptions {
  readonly travelThresholdPx?: number;
  readonly relativeNoise?: number;
  readonly absoluteFloor?: number;
  readonly binPx?: number;
  readonly borderBins?: number;
  readonly maxFindings?: number;
}

export interface FrameComparison {
  readonly popCount: number;
  readonly maxPopSize: number;
  readonly maxTravelPx: number;
  readonly travelledMarks: number;
  readonly comparedMarks: number;
  readonly findings: readonly PopFinding[];
}

export interface WaySummary {
  readonly way: string;
  readonly frames: number;
  readonly popCount: number;
  readonly maxPopSize: number;
  readonly maxTravelPx: number;
  readonly travelledMarks: number;
  readonly lateFrames: number;
  readonly totalLateMs: number;
  readonly stillChanges: number;
  readonly findings: readonly PopFinding[];
}

// source: half-pixel threshold matches the 1 px level error target (choose.ts ERROR_PX)
const DEFAULT_TRAVEL_PX = 0.5;
// source: bilinear resampling error on smooth radiance bins across sub-pixel camera steps
const DEFAULT_RELATIVE_NOISE = 0.25;
const DEFAULT_BIN_PX = 16;
const DEFAULT_BORDER_BINS = 2;
const DEFAULT_MAX_FINDINGS = 64;

export function projectWorldPoint(
  camera: CameraSnapshot,
  worldMpc: readonly [number, number, number],
): { readonly screenPx: readonly [number, number]; readonly depthMpc: number } | undefined {
  const dx = worldMpc[0] - camera.eyeMpc[0];
  const dy = worldMpc[1] - camera.eyeMpc[1];
  const dz = worldMpc[2] - camera.eyeMpc[2];
  const depthMpc = -(dx * camera.back[0] + dy * camera.back[1] + dz * camera.back[2]);
  if (!(depthMpc > 0)) return undefined;
  const rx = dx * camera.right[0] + dy * camera.right[1] + dz * camera.right[2];
  const ry = dx * camera.down[0] + dy * camera.down[1] + dz * camera.down[2];
  return {
    screenPx: [
      camera.widthPx * 0.5 + camera.focalPx * rx / depthMpc,
      camera.heightPx * 0.5 + camera.focalPx * ry / depthMpc,
    ],
    depthMpc,
  };
}

export function sameCameraSnapshot(first: CameraSnapshot, second: CameraSnapshot): boolean {
  if (first.focalPx !== second.focalPx || first.widthPx !== second.widthPx || first.heightPx !== second.heightPx) return false;
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(first.eyeMpc[axis]! - second.eyeMpc[axis]!) > 1e-9) return false;
    if (Math.abs(first.right[axis]! - second.right[axis]!) > 1e-9) return false;
    if (Math.abs(first.down[axis]! - second.down[axis]!) > 1e-9) return false;
    if (Math.abs(first.back[axis]! - second.back[axis]!) > 1e-9) return false;
  }
  return true;
}

export function reprojectGridPoint(
  prev: CameraSnapshot,
  next: CameraSnapshot,
  screenPx: readonly [number, number],
  depthMpc: number,
): readonly [number, number] | undefined {
  const xCam = (screenPx[0] - prev.widthPx * 0.5) * depthMpc / prev.focalPx;
  const yCam = (screenPx[1] - prev.heightPx * 0.5) * depthMpc / prev.focalPx;
  const worldMpc: [number, number, number] = [
    prev.eyeMpc[0] + xCam * prev.right[0] + yCam * prev.down[0] - depthMpc * prev.back[0],
    prev.eyeMpc[1] + xCam * prev.right[1] + yCam * prev.down[1] - depthMpc * prev.back[1],
    prev.eyeMpc[2] + xCam * prev.right[2] + yCam * prev.down[2] - depthMpc * prev.back[2],
  ];
  return projectWorldPoint(next, worldMpc)?.screenPx;
}

function splatBilinear(grid: Float64Array, width: number, height: number, gx: number, gy: number, weight: number) {
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  for (let dy = 0; dy <= 1; dy++) {
    const yy = y0 + dy;
    if (yy < 0 || yy >= height) continue;
    const wy = dy === 0 ? 1 - fy : fy;
    for (let dx = 0; dx <= 1; dx++) {
      const xx = x0 + dx;
      if (xx < 0 || xx >= width) continue;
      const wx = dx === 0 ? 1 - fx : fx;
      grid[yy * width + xx]! += weight * wx * wy;
    }
  }
}

export function sampleBilinear(grid: PictureGrid, x: number, y: number): number | undefined {
  if (x < 0 || y < 0 || x > grid.width - 1 || y > grid.height - 1) return undefined;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(grid.width - 1, x0 + 1);
  const y1 = Math.min(grid.height - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const row0 = y0 * grid.width;
  const row1 = y1 * grid.width;
  const top = grid.values[row0 + x0]! * (1 - fx) + grid.values[row0 + x1]! * fx;
  const bottom = grid.values[row1 + x0]! * (1 - fx) + grid.values[row1 + x1]! * fx;
  return top * (1 - fy) + bottom * fy;
}

export function compareWarpedPictures(
  prev: PictureGrid,
  next: PictureGrid,
  warp: (x: number, y: number) => readonly [number, number] | undefined,
  frame: number,
  options: {
    readonly relativeNoise?: number;
    readonly absoluteFloor?: number;
    readonly borderPx?: number;
    readonly cause?: PopCause;
    readonly maxFindings?: number;
  } = {},
): readonly PopFinding[] {
  const relativeNoise = options.relativeNoise ?? DEFAULT_RELATIVE_NOISE;
  const absoluteFloor = options.absoluteFloor ?? 1e-3;
  const border = options.borderPx ?? 1;
  const cause = options.cause ?? 'level-pop';
  const maxFindings = options.maxFindings ?? DEFAULT_MAX_FINDINGS;
  const findings: PopFinding[] = [];
  for (let y = border; y < prev.height - border; y++) {
    for (let x = border; x < prev.width - border; x++) {
      const mapped = warp(x, y);
      if (!mapped) continue;
      const [nx, ny] = mapped;
      if (nx < border || ny < border || nx > next.width - 1 - border || ny > next.height - 1 - border) continue;
      const before = prev.values[y * prev.width + x]!;
      const after = sampleBilinear(next, nx, ny);
      if (after === undefined) continue;
      const scale = Math.max(Math.abs(before), Math.abs(after), absoluteFloor);
      const diff = Math.abs(after - before);
      const ratio = diff / scale;
      if (ratio <= relativeNoise) continue;
      const detected: PopCause = before > absoluteFloor && after <= absoluteFloor * 0.05 ? 'hole' : cause;
      findings.push({
        frame,
        pixel: [Math.round(nx), Math.round(ny)],
        place: next.place,
        level: next.level,
        size: ratio,
        cause: detected,
      });
    }
  }
  findings.sort((a, b) => b.size - a.size || a.pixel[0] - b.pixel[0] || a.pixel[1] - b.pixel[1]);
  return findings.slice(0, maxFindings);
}

export function compareProjectedFrames(
  prevCamera: CameraSnapshot,
  nextCamera: CameraSnapshot,
  prevMarks: readonly ProjectedMark[],
  nextMarks: readonly ProjectedMark[],
  frame: number,
  options: PopOptions = {},
): FrameComparison {
  const still = sameCameraSnapshot(prevCamera, nextCamera);
  const travelThresholdPx = still ? 1e-4 : (options.travelThresholdPx ?? DEFAULT_TRAVEL_PX);
  const relativeNoise = still ? 1e-5 : (options.relativeNoise ?? DEFAULT_RELATIVE_NOISE);
  const binPx = options.binPx ?? DEFAULT_BIN_PX;
  const borderBins = options.borderBins ?? DEFAULT_BORDER_BINS;
  const maxFindings = options.maxFindings ?? DEFAULT_MAX_FINDINGS;

  const findings: PopFinding[] = [];
  let maxTravelPx = 0;
  let travelledMarks = 0;
  let comparedMarks = 0;

  const prevById = new Map<string, ProjectedMark>();
  for (const mark of prevMarks) {
    if (mark.id !== undefined) prevById.set(mark.id, mark);
  }
  for (const mark of nextMarks) {
    if (mark.id === undefined) continue;
    const before = prevById.get(mark.id);
    if (!before) continue;
    const expected = projectWorldPoint(nextCamera, before.worldMpc);
    if (!expected) continue;
    const [ex, ey] = expected.screenPx;
    if (ex < 0 || ey < 0 || ex >= nextCamera.widthPx || ey >= nextCamera.heightPx) continue;
    comparedMarks++;
    const travelPx = Math.hypot(mark.screenPx[0] - ex, mark.screenPx[1] - ey);
    if (travelPx > maxTravelPx) maxTravelPx = travelPx;
    if (travelPx > travelThresholdPx) {
      travelledMarks++;
      findings.push({
        frame,
        pixel: [Math.round(mark.screenPx[0]), Math.round(mark.screenPx[1])],
        place: mark.place,
        level: mark.level,
        size: travelPx,
        cause: still ? 'still-drift' : 'mark-travel',
      });
    }
  }

  const gridW = Math.max(4, Math.ceil(nextCamera.widthPx / binPx));
  const gridH = Math.max(4, Math.ceil(nextCamera.heightPx / binPx));
  const warpedPrev = new Float64Array(gridW * gridH);
  const current = new Float64Array(gridW * gridH);
  const binPlace = new Array<string>(gridW * gridH).fill('');
  const binLevel = new Array<string>(gridW * gridH).fill('');
  let prevTotal = 0;
  let nextTotal = 0;

  for (const mark of prevMarks) {
    if (!(mark.light > 0)) continue;
    const mapped = still ? { screenPx: mark.screenPx, depthMpc: mark.depthMpc } : projectWorldPoint(nextCamera, mark.worldMpc);
    if (!mapped) continue;
    const [sx, sy] = mapped.screenPx;
    if (sx < 0 || sy < 0 || sx >= nextCamera.widthPx || sy >= nextCamera.heightPx) continue;
    const gx = sx / binPx - 0.5;
    const gy = sy / binPx - 0.5;
    splatBilinear(warpedPrev, gridW, gridH, gx, gy, mark.light);
    prevTotal += mark.light;
  }

  for (const mark of nextMarks) {
    if (!(mark.light > 0)) continue;
    const [sx, sy] = mark.screenPx;
    if (sx < 0 || sy < 0 || sx >= nextCamera.widthPx || sy >= nextCamera.heightPx) continue;
    const gx = sx / binPx - 0.5;
    const gy = sy / binPx - 0.5;
    splatBilinear(current, gridW, gridH, gx, gy, mark.light);
    nextTotal += mark.light;
    const bx = Math.min(gridW - 1, Math.max(0, Math.floor(sx / binPx)));
    const by = Math.min(gridH - 1, Math.max(0, Math.floor(sy / binPx)));
    const idx = by * gridW + bx;
    if (!binPlace[idx]) {
      binPlace[idx] = mark.place;
      binLevel[idx] = mark.level;
    }
  }

  const meanBin = Math.max(prevTotal, nextTotal) / Math.max(1, gridW * gridH);
  const absoluteFloor = options.absoluteFloor ?? Math.max(1e-6, meanBin * 0.15);
  const margin = still ? 0 : borderBins;
  for (let by = margin; by < gridH - margin; by++) {
    for (let bx = margin; bx < gridW - margin; bx++) {
      const idx = by * gridW + bx;
      const before = warpedPrev[idx]!;
      const after = current[idx]!;
      const scale = Math.max(before, after, absoluteFloor);
      const diff = Math.abs(after - before);
      if (still && diff <= 1e-6 * Math.max(1, scale)) continue;
      const ratio = diff / scale;
      if (ratio <= relativeNoise) continue;
      const cause: PopCause = still ? 'still-drift' : before > absoluteFloor && after <= absoluteFloor * 0.05 ? 'hole' : 'level-pop';
      findings.push({
        frame,
        pixel: [Math.round((bx + 0.5) * binPx), Math.round((by + 0.5) * binPx)],
        place: binPlace[idx] || 'sky',
        level: binLevel[idx] || 'web',
        size: ratio,
        cause,
      });
    }
  }

  findings.sort((a, b) => b.size - a.size || a.pixel[0] - b.pixel[0] || a.pixel[1] - b.pixel[1]);
  const maxPopSize = findings.length ? findings[0]!.size : 0;
  return {
    popCount: findings.length,
    maxPopSize,
    maxTravelPx,
    travelledMarks,
    comparedMarks,
    findings: findings.slice(0, maxFindings),
  };
}

export function summarizeWay(
  way: string,
  frames: number,
  comparisons: readonly FrameComparison[],
  lateMsPerFrame: readonly number[],
  stillChanges = 0,
): WaySummary {
  const findings: PopFinding[] = [];
  let popCount = 0;
  let maxPopSize = 0;
  let maxTravelPx = 0;
  let travelledMarks = 0;
  for (const step of comparisons) {
    popCount += step.popCount;
    if (step.maxPopSize > maxPopSize) maxPopSize = step.maxPopSize;
    if (step.maxTravelPx > maxTravelPx) maxTravelPx = step.maxTravelPx;
    travelledMarks += step.travelledMarks;
    for (const item of step.findings) findings.push(item);
  }
  let lateFrames = 0;
  let totalLateMs = 0;
  for (const ms of lateMsPerFrame) {
    if (ms > 0) {
      lateFrames++;
      totalLateMs += ms;
    }
  }
  findings.sort((a, b) => b.size - a.size || a.frame - b.frame);
  return {
    way,
    frames,
    popCount,
    maxPopSize,
    maxTravelPx,
    travelledMarks,
    lateFrames,
    totalLateMs,
    stillChanges,
    findings: findings.slice(0, DEFAULT_MAX_FINDINGS),
  };
}
