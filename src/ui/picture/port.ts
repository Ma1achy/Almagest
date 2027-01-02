import type { PictureVisit } from '../../names/picture/gives';
import type { BareSession } from '../../session/index';

export const picturePort = new WeakMap<BareSession, PictureVisit>();
