import air from './air.wgsl?raw';
import coupled from './coupled.wgsl?raw';
import scatter from './scatter.wgsl?raw';
import steamSends from './steam/sends.wgsl?raw';
import flames from './flames.wgsl?raw';
import steamLight from './steam/light.wgsl?raw';

const cloudedAir = air
  .replace('// #place cloud_path', `var region: CloudRegion;
  var detail = vec3i(0);
  var gone = vec3f(1.0);
  var coarseDepth = 0.0;
  // source: OURS, thin cloud is lit once for so much depth and not at each step, which spares its walks toward the star
  var owed = CloudOwed();
  let swap = 1.2 / (0.45 + 1.1 * segment.jitter);`)
  .replace('// #place cloud_region', `if (t >= region.endKm - dist) {
      owed = CloudOwed();
      let left = region.present;
      region = cloudRegion(segment.bound, oKm, d, max(region.endKm, dist + t));
      if (left || region.present) { airHeld.nextT = -1.0; }
    }
    cloudTopKm = select(0.0, cl_top(region.cfg), region.present);
    let coverage = cloudCoverage(region, dist + t, foot);
    needCoarse = coverage.x < 1.0 || cloudCoverage(region, dist + t + coverage.y, foot).x < 1.0;
    bd.y = min(region.endKm - dist - t, coverage.y);`)
  .replace('// #place cloud_step', `var sample: CloudSample;
    let cloudFootKm = max(foot, select(0.001, 0.0003, region.stepKm == 0.0));
    if (region.present && (coverage.x > 0.0 || cloudCoverage(region, dist + t + ds, foot).x > 0.0)) {
      sample = cloudSample(region.cfg, region.axes * p + region.offsetKm, region.axes * d,
        dist + t, cloudFootKm, t1, hz, swap, ds, detail);
      detail = sample.detail;
      reads.x += sample.reads;
      if (sample.refine) { continue; }
      let longer = min(hurry, max(1.0, ds / max(sample.lengthKm, 1e-9)));
      ds = sample.lengthKm * longer;
      sample.depth *= longer;
      let fineShare = cloudCoverage(region, dist + t + 0.5 * ds, foot).x;
      sample.depth *= fineShare;
      coarseShare = 1.0 - fineShare;
    }`)
  .replace('// #place cloud_shadow', `if (region.present && sunCount > 0u) {
        let fineShade = cloudShade(region.cfg, region.axes * c + region.offsetKm, region.axes * airV3(sunBase), cloudFootKm, hz, cloudFootKm > swap);
        shade = mix(fineShade, 1.0, coarseShare);
      }`)
  .replace('// #place cloud_light', `if (sample.depth > 0.0) {
      owed.sample = sample;
      owed.point = region.axes * (p + d * (ds * hz)) + region.offsetKm;
      owed.air += (ea + ext.x + ext.y + ext.w + ext.z * mistCol) * ds;
      owed.depth += sample.depth;
      extraDepth = sample.depth;
    }
    if (owed.depth > select(0.0, 0.04, sample.depth > 0.0 && t + ds < min(endKm, region.endKm - dist) - 1e-6)) {
      owed.sample.depth = owed.depth;
      let lit = cloudLight(base, region, owed.sample, owed.point, d, cloudFootKm, swap, hz, max(0.0, t1 + extraDepth - owed.depth - coarseDepth), gone, owed.air);
      gone = lit.gone;
      lum += ta * airEx(-coarseDepth) * lit.radiance;
      reads.z += lit.shadowSteps;
      owed = CloudOwed();
    }`)
  .replace('// #place cloud_stop', `ray_worked += cloudWalked;
    cloudWalked = 0u;
    coarseDepth += all * ds;
    if (gone.z < 0.008) {
      return AirRayResult(lum, vec4f(0.0), 0u, dist, steps, reads.x, reads.y, reads.z);
    }`);

export const cloudInterval = [coupled, steamSends, flames, scatter, cloudedAir];
export const steamInterval = [coupled, steamSends, flames, steamLight, cloudedAir];
