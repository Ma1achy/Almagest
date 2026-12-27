/** A galaxy as its scene has it (makers/galaxy/types.ts), lengths in scale lengths of the disc; `tilt`: degrees from face-on. */
export interface Form { arms: number; armStrength: number; pitchDeg: number; flocc: number; bulge: number; bulgeFlat: number; bar: number; barLen: number; ring: number; ringR: number; dust: number; tilt: number; merging?: boolean }
/** `sun`: where the light comes from in the picture: right, down, towards the eye. */
export interface Sign { kind: 'rock' | 'cloud' | 'sea' | 'ice' | 'neptune' | 'giant' | 'soot' | 'lava' | 'moon' | 'comet' | 'hole' | 'star' | 'galaxy' | 'nebula' | 'picture'; ring?: boolean; heat?: string; /** Of a galaxy: its own form. */ form?: Form; sun?: [number, number, number]; image?: CanvasImageSource }
export interface Row {
  id: string; name: string; text?: string;
  share?: number;
  lit?: boolean;
  held?: boolean;
  apart?: boolean;
  says?: string;
  right?: [name: string, go: () => void];
  step?: (d: number, again?: boolean) => void;
  set?: (share: number, again?: boolean) => void;
  run?: () => void; /** What the middle does, one word. */ does?: string;
  type?: (text: string) => boolean; typed?: string;
}
