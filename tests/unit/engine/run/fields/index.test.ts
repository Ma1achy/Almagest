import { describe, expect, it } from 'vitest';
import { newFields } from '../../../../../src/engine/run/fields/stubs';
import { kind } from '../../../../../src/engine/run/things/kind';
import { template } from '../../../../../src/kinds/shared/template/index';

const here = { body: 'a', dir: [0, 0, 1], radiusM: 6e6 } as const;
describe('shared fields', () => {
  it('have a stub for everything', () => { const f = newFields().seal(); expect(f.at('land.relief', here)).toBe(0); expect(f.at('climate', here)).toHaveLength(12); expect(f.at('water.level', here)).toBeNull(); expect(f.who('medium')).toBe('stub'); });
  it('are changed in the order of the numbers, not of arrival', () => {
    const river = { id: 'river', field: 'land.relief', order: 20, value: (_: unknown, h: number) => h - 5 } as const, road = { id: 'road', field: 'land.relief', order: 40, value: (_: unknown, h: number) => h * 2 } as const, land = { id: 'land', field: 'land.relief', value: () => 100 } as const;
    for (const list of [[river, road], [road, river]]) { const f = newFields().own(land); list.forEach(c => f.change(c)); expect(f.seal().at('land.relief', here)).toBe(190); expect(f.who('land.relief')).toBe('land + river + road'); }
  });
  it('refuse a second owner, two changes at one number, and who comes late', () => {
    const land = (id: string) => ({ id, field: 'land.relief', value: () => 1 }) as const, c = (id: string) => ({ id, field: 'cover', order: 40, value: (_: unknown, b: { share: number; heightM: number; light: number }) => b }) as const;
    expect(() => newFields().own(land('a')).own(land('b'))).toThrow("belongs to 'a'"); expect(() => newFields().change(c('a')).change(c('b'))).toThrow('at 40'); expect(() => newFields().seal().own(land('a'))).toThrow('too late');
  });
  it('refuse a ring, with the names in it', () => {
    const f = newFields().own({ id: 'plants', field: 'cover', reads: ['climate'], value: () => ({ share: 1, heightM: 1, light: 1 }) }).own({ id: 'weather', field: 'climate', reads: ['cover'], value: () => [] });
    expect(() => f.seal()).toThrow(/cover \(plants\) -> climate \(weather\) -> cover|climate \(weather\) -> cover \(plants\) -> climate/);
  });
});

describe('a kind that breaks a rule', () => {
  const not = (over: object) => () => kind({ ...template, ...over } as never);
  it('is refused with the reason', () => {
    expect(not({ id: 'No Good' })).toThrow('small letters'); expect(not({ levels: [] })).toThrow('no level'); expect(not({ levels: [{ ...template.levels[2] }] })).toThrow('level 0 may need nothing');
    expect(not({ jobs: {} })).toThrow("needs the job 'fine'"); expect(not({ gpu: { wgsl: 'fn template_pose() {}' } })).toThrow('template_matter'); expect(not({ gpu: { wgsl: `${template.gpu.wgsl} @group(0) @binding(1) var<storage> x: u32;` } })).toThrow('binds');
    expect(not({ row: { ...template.row, time: { a: 'f32' } } })).toThrow('nobody fills it');
    expect(not({ levels: [template.levels[0], { ...template.levels[1], more: [{ corners: 3 }] }] })).toThrow('corners 0'); expect(not({ levels: [template.levels[0], { ...template.levels[1], whole: true }] })).toThrow('stands for the whole');
  });
});
