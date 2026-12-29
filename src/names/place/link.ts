import { fromText, MOST_WHOLE, toText } from './description/text';

// source: frozen v5 history snapshot of the spiral preset, 1440 by 900. Dictionary offsets belong to link format 0x42.
const FORMAT = 0x42;
const dictionary = new TextEncoder().encode(
  '&at=eyJtb21lbnQiOiIwIiwibWFkZSI6bnVsbH0",null,[2832.862667748059,8718.65479560657,18795.82455359388],' +
  '[0.22218153358001866,-0.03519009784651842,0.15242505983589336,0.9623739524133058],[0,0,0],0.028651672583482547]' +
  '{"version":"galaxy-jepa-s0-v5","params":{"seed":628,"nStellar":8400,"nDustEmit":4600,"nFgStars":0,"bulge":0.13,' +
  '"bulgeSize":0.12,"bulgeFlat":0.78,"sersicN":1.55,"thick":0.1,"halo":0.05,"arms":2,"pitchDeg":17.5,"armStrength":0.86,' +
  '"armWidth":0.28,"flocc":0.24,"bar":0.12,"barLen":0.55,"stellarMixing":1,"barAngleDeg":22,"ring":0,"ringR":1.05,' +
  '"nRings":1,"dust":0.74,"knots":0.84,"intrinsicLum1e6LsunR":24000,"photometricLit":true,"scaffoldOnly":false,' +
  '"unrestricted":false,"qualityTier":"desktop_96k","enableDiffuseStellar":true,"enableFractalDust":true,' +
  '"enableHiiNebulae":true,"smallNebulae":true,"softHaloEdge":true,"craftedGas":false,"gatheredClouds":true,' +
  '"liveEddies":true,"regionHistory":true,"enableStarClusters":true,"enableCameraStars":true,"bpPseudobulge":0,' +
  '"warpStrength":0,"warpAngleDeg":20,"lopsidedM1":0,"quenchRadius":0,"agnStrength":0,"agnConeDeg":30,"clumpVdi":0,' +
  '"tidalShells":0,"streamStrength":0,"mergerSep":0,"mergerAngleDeg":36,"mergerMassRatio":0.75,"collisionalRing":0,' +
  '"polarRing":0,"polarTiltDeg":84,"ramPressure":0,"ramAngleDeg":32,"gcSwarm":0,"winding":1,"prolate":false,"boxyA4":0,' +
  '"isophoteTwistDeg":0,"coreBreak":0,"jetStrength":0,"jetTiltDeg":22,"shellTime":72,"shellAxisDeg":25,"outerTail":0,' +
  '"mergerActive":false,"mStage":1.2,"mTime":10,"mPeri":1,"mTilt":22,"companions":0},"camera":{"schema":2,' +
  '"anchor":{"frame":"galaxy","kpcPerUnit":4.737963903587083},"position_kpc":[13422.00106360971,41308.67170942034,' +
  '89053.93827308361],"pivot_kpc":[0,0,0],"orientation":[0.22218153358001866,-0.03519009784651842,0.15242505983589336,' +
  '0.9623739524133058],"device":"ideal_space","focalLength_mm":17997.62311849186,"sensor":{"width_mm":14.4,"height_mm":9,' +
  '"pxW":1440,"pxH":900},"projection":"rectilinear","focusDistance_kpc":99081.5845295905,"digitalCrop":null,"framingCrop":1,' +
  '"roll_rad":0,"scene":{"panGal":[0,0,0],"flyPos":[0,-5.2,4.2],"orbitDistance":20912.27087115975,"fovYDeg":55,"zoom":0.68,' +
  '"digitalZoom":1,"sensorShortMm":9},"navigation":{"inclDeg":26,"azDeg":18,"paDeg":0,"winding":1,"baseScale256":36,' +
  '"flySpeed":1.8,"nearClip":0.015,"freeZeroGFly":false}},"obs":{"bandIds":["eye.l+ha5","eye.m+ha5","eye.s+ha5"],' +
  '"bandWavelengthsUm":[0.5666805366710981,0.5469368557362267,0.4516399229597428],"bandLabels":["Long cones","Middle cones",' +
  '"Short cones"],"distanceMpc":103.6917515761678,"redshiftZ":0.023,"exposureScale":0.2,"enableDust":true,"presentMode":1,' +
  '"provenanceFilter":-1,"displayGainMult":1,"halphaNarrowbandWeight":0,"shaderDebugMode":0,"enableDeepField":true,' +
  '"deepFieldDensity":0.35,"enableForegroundStars":false,"spikeMode":"clean","enableLensing":false,"einsteinRadius":1.5,' +
  '"lensAxisRatioQ":0.82,"lensCoreRadius":0.004,"lensPaDeg":18,"shearGamma":0.03,"shearPhiDeg":25,"enableLensedSource":true,' +
  '"sourceOffsetX":0.02,"sourceOffsetY":0.015,"sourceScale":0.14,"sourceRedshiftZ":1.85,"lensMode":"single","lensLock":true,' +
  '"cirrusStrength":0.14,"luptonQ":9.2,"volumetricScattering":1,"godRayStrength":0.85,"multiScatterBoost":1,' +
  '"exposureProgram":"Auto","observerLocation":"auto","freezeDetectorNoise":false,"look":"gallery","showAtRest":true,' +
  '"autoExposure":false,"meteringMode":"matrix","adaptationTimeSec":0.85,"displayGamut":"srgb","preferHdrDisplay":false,' +
  '"motionBlurStrength":0},"controls":{"scenarioId":"spiral","showCriticalCaustics":false,"showOctree":false,' +
  '"octreeChannel":"dust","showAxesAndDustBox":false},"graph":{"version":1,"device":{"view":"mode_a",' +
  '"survey":"hst_true_halpha","instrument":"ideal_space"},"medium":{"noise":"inherent","overflow":0,"bleed":false},' +
  '"effects":{"legacyOverlay":"none"}}}');
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
};

const FLOAT = 254, LONG = 255;
const matchTag = (count: number) => 128 + count - 4;
const numberByte = (x: number) => x === 45 || x === 46 || x >= 48 && x <= 57;

// source: LZ77 with a 16-bit offset and literal runs of up to 128 bytes. Multiplicative hash uses 2^32 / the golden ratio.
export function linkText(bytes: Uint8Array, state: string | undefined | false): string {
  if (state === false) return toText(bytes);
  const encoded = state && /^#state=([\w-]+)/.exec(state)?.[1];
  const scene = encoded ? fromText(encoded) : null;
  const begin = scene ? bytes.length - 4 - new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(2) + '["#state='.length : 0;
  const data = scene ? join(dictionary, bytes.subarray(0, begin), scene, bytes.subarray(begin + encoded!.length)) : join(dictionary, bytes);
  const digits = new Uint8Array(8), number = new DataView(digits.buffer);
  const length = scene?.length ?? 0;
  const out = [FORMAT, begin, length >> 16, length >> 8 & 255, length & 255];
  const last = new Int32Array(65536).fill(-1), prior = new Int32Array(data.length);
  const words = new DataView(data.buffer);
  const index = (i: number) => {
    const h = Math.imul(words.getUint32(i), 0x9e3779b1) >>> 16, old = last[h]!;
    prior[i] = old; last[h] = i;
  };
  let indexed = 0;
  let start = dictionary.length;
  const literals = (end: number) => {
    while (start < end) {
      const count = Math.min(end - start, 128);
      out.push(count - 1, ...data.subarray(start, start + count));
      start += count;
    }
  };
  const match = (i: number) => {
    let distance = 0, count = 0;
    // source: the 16-bit match window. Limit comparisons on long repeated input.
    let left = 32;
    for (let at = prior[i]!; at >= 0 && i - at <= 65535 && left--; at = prior[at]!) {
      if (words.getUint32(at) !== words.getUint32(i)) continue;
      let n = 4;
      while (n < 65535 && i + n < data.length && data[at + n] === data[i + n]) n++;
      if (n > count) { count = n; distance = i - at; }
      if (n === 65535 || i + n === data.length) break;
    }
    return { distance, count };
  };
  for (let i = start; i + 4 <= data.length; i++) {
    while (indexed <= i + 1 && indexed + 4 <= data.length) index(indexed++);
    const { distance, count } = match(i);
    if ((count || numberByte(data[i]!)) && matchTag(count) < FLOAT && i + 4 < data.length) {
      if (match(i + 1).count > Math.max(4, count + 1)) continue;
    }
    if (count < 9 && numberByte(data[i]!)) {
      let end = i;
      while (end < i + 24 && numberByte(data[end]!)) end++;
      const text = String.fromCharCode(...data.subarray(i, end));
      if (end - i > 10 && String(Number(text)) === text) {
        literals(i);
        number.setFloat64(0, Number(text)); out.push(FLOAT, ...digits);
        start = end;
        i = start - 1;
        continue;
      }
    }
    if (!count) continue;
    literals(i);
    const tag = matchTag(count);
    out.push(tag >= FLOAT ? LONG : tag, distance >> 8, distance & 255);
    if (tag >= FLOAT) out.push(count >> 8, count & 255);
    start = i + count;
    i = start - 1;
  }
  literals(data.length);
  return toText(out.length < bytes.length ? Uint8Array.from(out) : bytes);
}

export function linkBytes(text: string): Uint8Array | null {
  const match = /#at=([\w-]{20,})/.exec(text.slice(0, 2 * MOST_WHOLE));
  const bytes = match && fromText(match[1]!);
  if (!bytes || bytes[0] !== FORMAT) return bytes;
  const begin = bytes[1]!, length = bytes[2]! << 16 | bytes[3]! << 8 | bytes[4]!;
  const data = new Uint8Array(dictionary.length + MOST_WHOLE);
  data.set(dictionary);
  const words = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), encoder = new TextEncoder();
  let n = dictionary.length;
  for (let i = 5; i < bytes.length;) {
    const tag = bytes[i++]!;
    if (tag < 128) {
      const count = tag + 1;
      if (i + count > bytes.length || n + count > data.length) return null;
      data.set(bytes.subarray(i, i + count), n);
      n += count; i += count;
    } else if (tag === FLOAT) {
      if (i + 8 > bytes.length) return null;
      const digits = encoder.encode(String(words.getFloat64(i)));
      if (n + digits.length > data.length) return null;
      data.set(digits, n);
      n += digits.length; i += 8;
    } else {
      if (i + (tag === LONG ? 4 : 2) > bytes.length) return null;
      const distance = bytes[i++]! << 8 | bytes[i++]!;
      const count = tag === LONG ? bytes[i++]! << 8 | bytes[i++]! : tag - 128 + 4;
      if (distance < 1 || distance > n || n + count > data.length || count < 4) return null;
      for (let end = n + count; n < end; n++) data[n] = data[n - distance]!;
    }
  }
  const record = data.subarray(dictionary.length, n);
  if (!length) return record;
  if (begin + length > record.length || record.length - length + Math.ceil(4 * length / 3) > MOST_WHOLE) return null;
  const state = new TextEncoder().encode(toText(record.subarray(begin, begin + length)));
  return join(record.subarray(0, begin), state, record.subarray(begin + length));
}
