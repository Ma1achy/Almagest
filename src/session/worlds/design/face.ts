import { failed } from '../../../core/result';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import type { Answer, Face, FaceName, PlaceAsked, Take } from '../../../universe/address/faces';
import { catalogueAddress } from '../../../universe/catalogue/address';

export function designedFace(face: FaceName, base: Face<unknown>, take: Take): Face<unknown> {
  if (face !== 'ground' && face !== 'ages' && face !== 'waters' && face !== 'clouds' && face !== 'weather' && face !== 'air' && face !== 'magnetism' && face !== 'gravity') return base;
  return {
    moved: base.moved,
    async of(asked: PlaceAsked): Promise<Answer<unknown>> {
      const parts = placeParts(asked.address);
      if (!parts.ok) return base.of(asked);
      const { galaxy, star, body } = parts.value;
      if (catalogueAddress(galaxy).ok) return base.of(asked);
      const { designNamed } = await import('./index');
      const design = designNamed(galaxy);
      if (!design) return base.of(asked);
      if (star && placeKey({ galaxy, star }) !== design.scene.frame.id)
        return failed({ kind: 'nothing-there', address: asked.address, what: 'star in this design' });
      const maker = design.scene.spheres.find(({ id }) => id === body)?.land?.place?.maker;
      if (maker) await (await import('../../../makers/land/local-ground/makers')).makerSoon(maker);
      if (face === 'ground') return (await import('./surface')).designSurface(asked, design, body, take);
      if (face === 'weather' || face === 'clouds') {
        const { giantOf, giantWeather, giantClouds } = await import('./giant');
        if (giantOf(design, body)) return face === 'weather' ? giantWeather(asked, design, body) : giantClouds(asked, design, body, take);
        if (face === 'weather') return base.of(asked);
      }
      if (face === 'clouds') return (await import('./clouds')).designClouds(asked, design, body, take);
      if (face === 'air') return (await import('./air')).designAir(asked, design, body, take);
      if (face === 'gravity' || face === 'magnetism') {
        if (!design.system || !star || !body && face === 'magnetism') return failed({ kind: 'nothing-there', address: asked.address, what: 'a star system behind this design' });
        if (face === 'gravity') return (await import('./gravity')).designGravity(asked, design, design.system);
        return (await import('../../deep-field/faces')).bodyEnvironment(design.system, body!, asked.moment);
      }
      if (face === 'waters') return (await import('./waters')).designWaters(asked, design, body);
      // source: OURS, a design is made for one day and tells no age; that is nothing owed, so whoever asks goes on without
      return failed({ kind: 'nothing-there', address: asked.address, what: 'age told of ' + design.name });
    },
  };
}
