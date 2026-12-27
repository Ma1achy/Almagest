import { stellarProfile } from '../../../../engine/camera/observe/detector';
import { ab } from '../../../../engine/camera/observe/budget';
import { localBubble, localDust } from '../../physics/gas/field';
import { KAPPA_D } from '../../physics/gas/light/metallicity';
import { cameraViewKey, cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../../../../core/camera/state';
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_KNOTS } from '../../../../core/stream/names';
import { maxPhysicalStarLum1e6LsunR } from '../../scene/stellar/luminosity';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, SplatComponent, Word } from '../../types';
import { associationOffset, clusterUnresolvedSources, kingTable, sampleKingRadius, type ClusterUnresolvedSource } from './cluster-king';
import { smoothstep01, type GalaxyStructureContext } from '../galaxy-field';
import { SplatBufferWriter } from '../writer';

// Shared across the entire view. The catalogue and its dust phase keys
// never change when an observation resolves a different set of stars.
const CAPACITY = 32768;

/** Five-sigma point detection over a noise-equivalent PSF footprint.
 * Detector uniforms carry electrons per nMgy, sky + dark, read rms and reads.
 * Use a common r proxy for all channels so filter taps see the same stars. */
export function detectionLimit(co: Float32Array, beamPixels: number, foregroundNmgy = 0) {
  const reads = Math.max(1, co[27]!);
  const background = beamPixels * reads * (foregroundNmgy * co[17]! +
    (co[21]! + co[23]! ** 2) / Math.max(co[25]! || 1, 1e-12));
  const electrons = 12.5 + Math.sqrt(156.25 + 25 * background);
  return electrons / Math.max(1e-30, co[17]! * reads);
}

// The bright tail has dN/dL = A/L². Below the turnoff use the
// catalogue main-sequence approximation L ~ M^4. A Salpeter mass
// function then gives N(>L) ~ L^(-1.35/4). With lifetime ~ M/L,
// the turnoff is (10 Gyr / age)^(4/3) solar luminosities. Integrate
// both branches for A instead of extending L^-2 to arbitrarily faint
// magnitudes, where it would spend the entire budget each decade.
const beta = 1.35 / 4;
export function clusterLuminosityFunction(total: number, logAge: number) {
  const top = maxPhysicalStarLum1e6LsunR(logAge);
  const turn = Math.min(top, 1e-6 * 10 ** ((10-logAge)*4/3));
  const a = total / (Math.log(top/turn) + 1/(1-beta));
  const giants = a * (1/turn - 1/top);
  return {
    top,
    brighterThan: (l: number) => l >= turn ? Math.max(0, a * (1/l - 1/top))
      : giants + a/(beta*turn) * ((turn/l)**beta - 1),
    luminosity: (rank: number) => rank <= giants ? 1/(rank/a + 1/top)
      : turn * (1 + (rank-giants)*beta*turn/a)**(-1/beta),
  };
}

/** Poisson arrival times in cumulative number. Draws are indexed by rank,
 * independently of the resolution and of the three position variates. */
export function memberRankStep(seed: number, id: number, j: number) {
  return -Math.log1p(-.999999 * randF32(seed, STREAM_PHOTO_KNOTS, id, 80 + j));
}

function place(writer: SplatBufferWriter, s: ClusterUnresolvedSource, seed: number, j: number, lum: number) {
  const draw = (k: number) => randF32(seed, STREAM_PHOTO_KNOTS, s.seed, 4 * j + k);
  const loose = s.concentration === .5;
  const [dx,dy,dz] = loose ? associationOffset(s.seed,Math.floor(draw(3)*4)) : [0,0,0];
  const r = sampleKingRadius(s.concentration, draw(0)) * (loose ? .5 : 1);
  const cosT = 2 * draw(1) - 1, ph = 2 * Math.PI * draw(2);
  const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
  const vx = (dx! + r * sinT * Math.cos(ph)) * s.tidal[0], vy = (dy! + r * sinT * Math.sin(ph)) * s.tidal[1];
  const vz = (dz! + r * cosT) * s.tidal[2];
  const [qx,qy,qz,qw] = s.quat;
  const tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx);
  writer.emit({
    x: s.center[0] + vx + qw * tx + qy * tz - qz * ty,
    y: s.center[1] + vy + qw * ty + qz * tx - qx * tz,
    z: s.center[2] + vz + qw * tz + qx * ty - qy * tx,
    sx: 1e-4, sy: 1e-4, sz: 1e-4, qx: 0, qy: 0, qz: 0, qw: 1,
    lum1e6Lsun: lum, u0: s.logAgeYr, u1: s.logZSolar,
    tauV0: 0, microDetail: 0, dustOrNeb: 0, clsId: 1,
    component: s.concentration === 1.5 ? SplatComponent.HALO : SplatComponent.CLUMP,
    archetype: SplatArchetype.POINT_STAR,
    seedId: (Math.imul(s.seed, 0x9e3779b1) + j) >>> 0,
  });
  // Preserve the smooth tail below the catalogue writer's precision floor.
  if (lum < 1e-8) writer.buf[(writer.count - 1) * STRIDE + Word.log_amp] = Math.log(Math.expm1(lum));
}

// Most clusters near the plane are hidden by dust many times over. Such a
// verdict stands while the eye moves by less than this share of the range:
// no member is drawn either way, so the picture never depends on the path.
const DARK_MARGIN = 2;
const DARK_TRAVEL = .01;

// The detection limit applies at the observer. Estimate the intervening
// column from the same continuous gas table used to populate the volume.
// This only selects the split. Transport applies the extinction exactly once.
function foreground(ctx: GalaxyStructureContext) {
  const pc = 1000 * ctx.units.kpcPerUnit;
  const bubble = ctx.gas && localBubble(ctx, ctx.gas.tables.kpcPerUnit);
  const density = stellarProfile(ctx.params);
  const unit = ctx.params.intrinsicLum1e6LsunR * 1e6 / pc**2 * ab(4.65 + 21.572);
  const luminance = (column: number) => column * unit;
  return (center: readonly number[], x: number, y: number, z: number, range: number, near: number,
    limit: number, cutoff: number, corrected: (limit: number, tau: number, light: number) => number) => {
    // A scalar return is only a lower bound. Never cache one as a column.
    const clear = corrected(limit, 0, 0);
    if (clear >= cutoff) return clear;
    // Integrate from the near side of the disc towards the source. The
    // detector already includes the column inside the near clip.
    const length = Math.max(0, Math.min(range - near, 6, 3 * range / Math.max(.001, Math.abs(z))));
    // Quadratic spacing resolves the thin gas layer at the source.
    let tau = 0, column = 0, crossed = false;
    for (let i = 15; i >= 0; i--) {
      const step = (2*i + 1) * length / 256;
      const t = (i*i + i + .5) * length / (256*range);
      const a = center[0]! - x*t, b = center[1]! - y*t, c = center[2]! - z*t;
      const radius = Math.sqrt(a*a + b*b);
      const dt = ctx.gas ? localDust(ctx,a,b,c,bubble,radius) * KAPPA_D * step * pc : 0;
      column += density(a,b,c,radius) * Math.exp(-tau - .5*dt) * step;
      tau += dt;
      // Both foreground photons and dust can only raise the threshold.
      if (i > 0 && (i & 1) === 0) {
        const lower = corrected(limit, tau, luminance(column));
        // One more pair usually proves a hidden cluster dark by a margin.
        if (lower >= DARK_MARGIN * cutoff || (lower >= cutoff && crossed)) return lower;
        crossed = lower >= cutoff;
      }
    }
    return { tau, brightness: luminance(column) };
  };
}

export class ClusterFrame {
  readonly sources: ClusterUnresolvedSource[];
  readonly members: SplatBufferWriter;
  private readonly slots = new Map<number, number>();
  // Cache the intrinsic, observer-independent Poisson draw with its slot.
  // The cumulative rank lets us continue the series after a resident prefix.
  private readonly placementSeeds: Float64Array;
  private readonly drawRanks: Float64Array;
  private readonly intrinsic: Float64Array;
  private readonly written: Float64Array;
  // Stage only new records until all returning slots have been reserved.
  private readonly pendingDraw: Float64Array;
  private readonly pendingRaw: Float64Array;
  private readonly firstLight: Float64Array;
  private firstSeed?: number;
  private readonly beams: Float64Array;
  private readonly limits: Float64Array;
  private readonly functions: ReturnType<typeof clusterLuminosityFunction>[];
  private readonly totals: number[];
  private readonly owners: Int32Array;
  private readonly lights: Float64Array;
  private readonly ranks: Uint32Array;
  private readonly used: Uint8Array;
  private readonly keys: Float64Array;
  // Turning in place can reuse foreground integrals. Reusing a nearby
  // eye instead makes the detection threshold depend on the flight path.
  private readonly fronts: Float64Array;
  /** Per cluster: the eye of its last dark verdict and the limit's lower bound over the clear one. */
  private readonly dark: Float64Array;
  private darkKey = '';
  private readonly integrate?: ReturnType<typeof foreground>;
  private lastView = '';
  activeCount = 0;
  private highWater = 0;
  private uploadedAt = -1;
  private dirtyStart = CAPACITY;
  private dirtyEnd = 0;

  private changed(slot: number) {
    this.dirtyStart = Math.min(this.dirtyStart, slot);
    this.dirtyEnd = Math.max(this.dirtyEnd, slot + 1);
  }

  /** The preceding dynamic block may grow or shrink. Moving the cluster
   * block invalidates all its slots, including the dark ones. */
  upload(queue: GPUQueue, buffer: GPUBuffer, start: number) {
    const moved = start !== this.uploadedAt || buffer !== this.uploadedBuffer;
    const lo = moved ? 0 : this.dirtyStart;
    const hi = moved ? this.members.count : this.dirtyEnd;
    const bytes = STRIDE * 4;
    if (hi > lo) queue.writeBuffer(buffer, (start + lo) * bytes,
      this.members.buf.buffer, lo * bytes, (hi - lo) * bytes);
    this.uploadedAt = start;
    this.uploadedBuffer = buffer;
    this.dirtyStart = CAPACITY;
    this.dirtyEnd = 0;
    return hi > lo;
  }
  private uploadedBuffer?: GPUBuffer;

  /** `groups`: the disc's own young groups are drawn (near-groups.ts), so its association rows only carry their spectra. */
  constructor(splats: Float32Array, ctx?: GalaxyStructureContext, groups = false) {
    if (ctx) this.integrate = foreground(ctx);
    this.sources = clusterUnresolvedSources(splats).filter(s => !groups || s.concentration === 1.5);
    this.totals = this.sources.map(s => s.lum1e6LsunR);
    this.functions = this.sources.map(s => clusterLuminosityFunction(s.lum1e6LsunR, s.logAgeYr));
    this.members = new SplatBufferWriter(this.sources.length ? CAPACITY : 1);
    this.owners = new Int32Array(this.members.capacity);
    this.lights = new Float64Array(this.members.capacity);
    this.ranks = new Uint32Array(this.members.capacity);
    this.placementSeeds = new Float64Array(this.members.capacity);
    this.drawRanks = new Float64Array(this.members.capacity);
    this.intrinsic = new Float64Array(this.members.capacity);
    this.written = new Float64Array(this.members.capacity);
    this.pendingDraw = new Float64Array(this.members.capacity);
    this.pendingRaw = new Float64Array(this.members.capacity);
    this.keys = new Float64Array(this.members.capacity).fill(-1);
    this.used = new Uint8Array(this.members.capacity);
    this.firstLight = new Float64Array(this.sources.length);
    this.beams = new Float64Array(this.sources.length);
    this.limits = new Float64Array(this.sources.length);
    this.fronts = new Float64Array(6 * this.sources.length).fill(NaN);
    this.dark = new Float64Array(4 * this.sources.length).fill(NaN);
  }

  /** Returns the same sources consumed by clusterUnresolvedEmissivity.
   * Only their remaining fraction is uploaded to the diffuse pass. */
  update(camera: CameraState, seed: number, limitNmgy: number, kpcPerUnit: number, beamPixels: number,
    detector?: { co: Float32Array; area: number }) {
    const view = [cameraViewKey(camera),seed,limitNmgy,kpcPerUnit,beamPixels,detector?.area,detector?.co[17],detector?.co[27]].join('/');
    if (view === this.lastView) return this.sources;
    this.lastView = view;
    const eye = cameraEye(camera), rot = cameraRotationMatrix(camera), focal = cameraFocalPx(camera);
    const near = camera.nearClip ?? .012;
    const corrected = detector && ((limit: number, tau: number, brightness: number) =>
      limit * (detectionLimit(detector.co, beamPixels, brightness * detector.area) / limitNmgy)
        * Math.exp(Math.min(20, tau)));
    // All later cumulative ranks are fainter. The same intrinsic budget
    // cap applies in the draw loop, before any observational fade.
    if (detector && this.integrate && this.firstSeed !== seed) {
      this.firstSeed = seed;
      for (let i = 0; i < this.sources.length; i++) {
        const rank = memberRankStep(seed, this.sources[i]!.seed - 40000, 0);
        this.firstLight[i] = Math.min(this.functions[i]!.luminosity(rank), .9 * this.totals[i]!);
      }
    }
    const darkKey = [near,seed,limitNmgy,beamPixels,detector?.area,detector?.co[17],detector?.co[27]].join('/');
    if (darkKey !== this.darkKey) {
      this.darkKey = darkKey;
      this.dark.fill(NaN);
    }
    const capacity = Math.max(0, CAPACITY - this.sources.length);
    let demand: number;
    // If the first draw is already too faint, a lower bound on the limit
    // gives an upper bound on demand. When that fits, share is exactly 1.
    // Otherwise retry with exact demand in the original summation order.
    for (let exact = false; ; exact = true) {
      demand = 0;
      let deferred = false;
      for (let i = 0; i < this.sources.length; i++) {
        const s = this.sources[i]!;
        const x = s.center[0]-eye[0], y = s.center[1]-eye[1], z = s.center[2]-eye[2];
        const axis = (k: number) => rot[k]!*x + rot[k+1]!*y + rot[k+2]!*z;
        const depth = -axis(6), radius = Math.max(s.tidal[0], s.tidal[1], s.tidal[2]);
        // Fade the scheduling margin beyond the tidal sphere. Crossing a
        // viewport edge must not reshuffle the limits of other clusters.
        const edge = Math.min(depth+radius, radius + (depth+radius)*camera.width/(2*focal)-Math.abs(axis(0)),
          radius + (depth+radius)*camera.height/(2*focal)-Math.abs(axis(3)));
        const range = Math.max(camera.nearClip ?? .012, Math.hypot(x,y,z));
        // Project the half-light ellipsoid onto the tangent plane.
        // Its area is pi a b c times the inverse radial scale.
        const [a,b,c] = s.tidal;
        const [qx,qy,qz,qw] = s.quat;
        const tx = 2*(qz*y-qy*z), ty = 2*(qx*z-qz*x), tz = 2*(qy*x-qx*y);
        const inv = Math.hypot((x+qw*tx+qz*ty-qy*tz)/a, (y+qw*ty+qx*tz-qz*tx)/b,
          (z+qw*tz+qy*tx-qx*ty)/c) / range;
        const pixels = Math.PI*a*b*c*inv * (kingTable(s.concentration).halfLight * focal / range) ** 2;
        const beams = 2 * pixels / beamPixels;
        // M_sun,r = 4.65 AB, distance modulus with range in kpc.
        let limit = limitNmgy * 10 ** (.4 * (4.65 + 10 - 22.5)) * (range*kpcPerUnit) ** 2 / 1e6;
        const lf = this.functions[i]!;
        if (this.integrate && corrected && edge > -radius && limit < lf.top) {
          const f = this.fronts, o = 6*i;
          let complete = f[o] === eye[0] && f[o+1] === eye[1] && f[o+2] === eye[2] && f[o+3] === near;
          if (!complete) {
            // At most one projected beam makes demand independent of the
            // luminosity function. Above its ceiling the expected count is zero.
            const cutoff = exact && beams > 1 ? lf.top : this.firstLight[i]!;
            const held = this.dark, h = 4*i;
            const mx = eye[0]!-held[h]!, my = eye[1]!-held[h+1]!, mz = eye[2]!-held[h+2]!;
            const bound = limit * held[h+3]!;
            const front = !exact && bound >= DARK_MARGIN * cutoff && mx*mx+my*my+mz*mz <= (DARK_TRAVEL*range)**2 ? bound
              : this.integrate(s.center,x,y,z,range,near,limit,cutoff,corrected);
            if (typeof front === 'number') {
              if (front !== bound && front >= DARK_MARGIN * cutoff) {
                held[h] = eye[0]!; held[h+1] = eye[1]!; held[h+2] = eye[2]!; held[h+3] = front / limit;
              }
              limit = front;
              if (beams > 1 && limit < lf.top) deferred = true;
            } else {
              f[o] = eye[0]!; f[o+1] = eye[1]!; f[o+2] = eye[2]!; f[o+3] = near;
              f[o+4] = front.tau; f[o+5] = front.brightness;
              complete = true;
            }
          }
          if (complete) {
            limit = corrected(limit, f[o+4]!, f[o+5]!);
          }
        }
        this.limits[i] = limit;
        // Leave room for Poisson scatter above the detection limit.
        const expected = lf.brighterThan(Math.max(limit,1e-30));
        this.beams[i] = Math.min(beams, expected + 6*Math.sqrt(expected) + 1) * smoothstep01(-radius, 0, edge);
        demand += this.beams[i]!;
      }
      if (exact || !deferred || demand <= capacity) break;
    }
    // Bound even the rounding up of fractional first ranks. No iteration
    // order dependent cut when a second cluster enters the field.
    const share = Math.min(1, capacity / Math.max(1,demand));
    const writer = this.members;
    this.used.fill(0,0,this.highWater);
    this.activeCount = 0;
    let pending = 0;
    for (let i = 0; i < this.sources.length; i++) {
      const s = this.sources[i]!, total = this.totals[i]!;
      const lf = this.functions[i]!;
      const limit = this.limits[i]!;
      const count = share * this.beams[i]!;
      // Cap the intrinsic draw before applying the detection fade. A
      // partially detected giant cannot fund a new rank as it fades.
      let t = 0, remaining = total, budget = .9 * total;
      for (let j = 0; j < count; j++) {
        const slot = this.slots.get(s.slot * CAPACITY + j);
        const resident = slot !== undefined && this.placementSeeds[slot] === seed;
        let raw: number;
        if (resident) {
          t = this.drawRanks[slot]!;
          raw = this.intrinsic[slot]!;
        } else {
          t += memberRankStep(seed, s.seed - 40000, j);
          raw = Math.min(lf.luminosity(t), budget);
        }
        if (raw <= limit) break;
        budget -= raw;
        const light = raw * smoothstep01(1,2,raw / limit)
          * smoothstep01(j, j+1, count);
        // The band LUT reserves log_amp <= -22 for zero. Leave the
        // unrepresentable tail in the parent instead of debiting it.
        if (!(light > Math.log1p(Math.exp(-22)))) break;
        this.activeCount++;
        if (slot !== undefined) this.used[slot] = 1;
        if (resident) {
          // The current detector and projected share can change the weight,
          // even when the intrinsic luminosity and position are unchanged.
          const pos = slot * STRIDE + Word.log_amp;
          if (this.written[slot] !== light || writer.buf[pos] === -200) {
            this.written[slot] = light;
            const value = Math.fround(light > 20 ? light : Math.log(Math.expm1(light)));
            if (!Object.is(value, writer.buf[pos])) {
              this.changed(slot);
              writer.buf[pos] = value;
            }
          }
        } else {
          this.owners[pending] = i;
          this.ranks[pending] = j;
          this.pendingDraw[pending] = t;
          this.pendingRaw[pending] = raw;
          this.lights[pending++] = light;
        }
        remaining -= light;
      }
      s.lum1e6LsunR = remaining;
    }
    // Reserve returning stars first. Only reclaim fully dark slots,
    // including when crossing between two crowded views at capacity.
    let free = 0;
    for (let n = 0; n < pending; n++) {
      const s = this.sources[this.owners[n]!]!, j = this.ranks[n]!;
      const key = s.slot * CAPACITY + j;
      let slot = this.slots.get(key);
      if (slot === undefined) {
        while (this.used[free]) free++;
        slot = free++;
        this.slots.delete(this.keys[slot]!);
        this.keys[slot] = key;
        this.slots.set(key, slot);
        this.used[slot] = 1;
        this.highWater = Math.max(this.highWater,slot+1);
      }
      this.placementSeeds[slot] = seed;
      this.drawRanks[slot] = this.pendingDraw[n]!;
      this.intrinsic[slot] = this.pendingRaw[n]!;
      this.written[slot] = this.lights[n]!;
      this.changed(slot);
      writer.count = slot;
      place(writer, s, seed, j, this.lights[n]!);
    }
    writer.count = this.highWater;
    for (let k = 0; k < this.highWater; k++)
      if (!this.used[k] && writer.buf[k*STRIDE+Word.log_amp] !== -200) {
        this.changed(k);
        writer.buf[k*STRIDE+Word.log_amp] = -200;
      }
    return this.sources;
  }

  parentSlot(member: number) {
    return Math.floor(this.keys[member]! / CAPACITY);
  }

  writeWeights(weights: Float32Array, offset: number) {
    this.sources.forEach((s,i) => { weights[s.slot] = s.lum1e6LsunR / this.totals[i]!; });
    weights.fill(1,offset,offset+this.members.count);
  }
}
