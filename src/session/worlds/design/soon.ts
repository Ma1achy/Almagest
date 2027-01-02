import { starPart } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import type { Design } from './scene';

// source: OURS, a galaxy of the catalogue is no design, and only for another name are the makers of all designs fetched
export async function designSoon(name: string): Promise<Design | undefined> {
  return catalogueAddress(name).ok ? undefined : (await import('./index')).designNamed(name);
}

export async function designSystem(key: string): Promise<Design | undefined> {
  const [name, star, ...rest] = key.split('>');
  if (!name || !star || rest.length) return;
  const design = await designSoon(name);
  if (design && starPart(design.scene.of!) === star) return design;
}
