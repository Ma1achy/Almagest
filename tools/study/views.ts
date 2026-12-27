// The default looks of studied nebulae as views for tools/variety/views.mjs, which draws them with the whole renderer:
//   npx vite-node tools/study/views.ts '{"names":["cassiopeia"],"width":256,"height":256,"obs":{}}' > VIEWS.json
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/makers/galaxy/catalogue/milky-way';
import { studyBuild, type StudyId } from '../../src/engine/study/index';
import { studyPlace, STUDY_FOV_DEG } from '../../src/engine/study/place';
import { mat3ToQuat } from '../../src/core/camera/state';
const o = { names: [] as StudyId[], width: 256, height: 256, obs: {}, params: {}, stage: undefined, ...JSON.parse(process.argv[2] ?? '{}') } as { names: StudyId[]; width: number; height: number; obs: object; params: object; stage?: string };
process.stdout.write(JSON.stringify(o.names.map(name => {
  const p = studyPlace(studyBuild(name), 1000 * K), f = p.ahead, down = p.up.map(x => -x), right = [down[1]! * -f[2] - down[2]! * -f[1], down[2]! * -f[0] - down[0]! * -f[2], down[0]! * -f[1] - down[1]! * -f[0]];
  return { name, scenario: 'milky_way', params: { study: name, ...o.params }, obs: o.obs, width: o.width, height: o.height, stage: o.stage,
    camera: { mode: 'fly', flyPos: p.eye, flyQuat: Array.from(mat3ToQuat(new Float32Array([...right, ...down, ...f.map(x => -x)]))), fovYDeg: STUDY_FOV_DEG, nearClip: 1e-8 } };
})));
