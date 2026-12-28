export type Meaning =
  | 'schema field'
  | 'schema option'
  | 'property'
  | 'string trim'
  | 'array map'
  | 'map constructor'
  | 'constructor'
  | 'express next'
  | 'mongoose populate'
  | 'unresolved call';

export interface ContextHints {
  meaning?: Meaning;
  trimEnabled?: boolean;
  mapDoubles?: true;
}
