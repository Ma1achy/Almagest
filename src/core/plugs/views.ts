export type ShaderDebugMode = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type OctreeChannel = 'dust' | 'gas' | 'ionised' | 'stars' | 'whole';

export interface FieldChoice {
  layout: 'side' | 'height';
  list: readonly { id: string; name: string; unit: string; shape: string; why?: string }[];
  pointer?: [number, number];
}

export interface ViewCard {
  readonly id: string;
  readonly label: string;
  readonly sentence: string;
  readonly scale?: string | readonly string[];
  readonly order?: number;
  readonly mode?: ShaderDebugMode;
  readonly channel?: OctreeChannel;
  readonly live?: boolean;
  readonly flat?: boolean;
  readonly bare?: boolean;
  readonly aliases?: readonly string[];
  readonly marks?: Omit<MarkView, 'world'> & { readonly fromWorld?: true };
}

export type MarkLayer = 'patches' | 'lines' | 'marks' | 'letters';
export interface MarkView {
  readonly levels?: readonly string[];
  readonly layers?: readonly MarkLayer[];
  readonly catalogue?: true;
  readonly catalogueAll?: true;
  readonly webCells?: true;
  readonly axes?: true;
  readonly channel?: OctreeChannel;
  readonly world?: string;
  readonly surfaceFace?: 'sound' | 'contact';
}

export interface MarkOverlay {
  readonly id: string;
  readonly marks: MarkView;
  readonly strength: number;
  readonly through: boolean;
}
