import { expect, it } from 'vitest';
import { described, metalName, settled } from './metal.mjs';

it('gives every number that a pipeline sets its value before the text is turned into that of Metal', () => {
  expect(settled('override nearM: f32;\noverride n: u32 = 3u;\noverride on: bool;\n', { nearM: 0.5 })).toBe('const nearM: f32 = 0.5;\nconst n: u32 = 3u;\nconst on: bool = true;\n');
});

it('describes a pipeline by the names that the text of Metal has for its entries', () => {
  const text = '[[max_total_threads_per_threadgroup(64)]] kernel void tiles(\n) {}\nvertex cornerOutput corner_(\n) {}';
  expect(metalName(text, 'tiles')).toBe('tiles');
  expect(metalName(text, 'corner')).toBe('corner_');
  expect(described({ compute: 'tiles' }, { compute: { label: 'text0', name: 'tiles' } })).toEqual({
    libraries: { paths: [{ label: 'text0', path: 'text0.metallib' }] }, pipelines: { compute_pipelines: [{ compute_function: 'alias:text0#tiles' }] } });
  const { libraries, pipelines } = described({ vertex: 'corner', fragment: 'pixel', formats: ['rgba32uint'] }, { vertex: { label: 'text0', name: 'corner_' }, fragment: { label: 'text1', name: 'pixel' } });
  expect(libraries.paths).toHaveLength(2);
  expect(pipelines.render_pipelines[0]).toMatchObject({ vertex_function: 'alias:text0#corner_', fragment_function: 'alias:text1#pixel', color_attachments: [{ pixel_format: 'RGBA32Uint' }], raster_sample_count: 1 });
});
