import type { Row, Finding } from '../analysis/types';
import type { Config } from '../analysis/config';
export const blank = {
  name: '',
  description: '',
  tags: '',
  version: '',
  scenario: '',
  environment: '',
  device: '',
  browser: '',
  cache: '',
  network: '',
  baseline: false,
  pinned: false,
};
export type Notes = typeof blank;
export type Signal = { category: Finding['category']; ids: string[] };
export interface Meta extends Notes {
  id: string;
  created: number;
  start: number | null;
  end: number | null;
  duration: number | null;
  origin: string;
  count: number;
  bytes: number;
  missing: number;
  median: number | null;
  p95: number | null;
  errors: number;
  schema: number;
  engine: string;
  config: Config;
  diagnostics: Record<string, number> | null;
  strict: boolean;
}
export interface Session {
  meta: Meta;
  rows: readonly Row[];
  signals: Signal[] | null;
}
export type Profile = {
  id: string;
  name: string;
  enabled: boolean;
  limits: Record<string, number>;
};
export type Reading = number | null;
export type Classification =
  'Improved' | 'Regressed' | 'Unchanged' | 'Newly introduced' | 'Removed' | 'Inconclusive';
export type Rule = { absolute: number; relative: number };
export interface Options {
  routes: string[];
  fingerprints: boolean;
  rules: Record<string, Rule>;
  profile?: Profile | undefined;
}
export type Bucket = {
  name: string;
  method: string;
  domain: string;
  type: string;
  level: string;
  ambiguous: boolean;
  left: Row[];
  right: Row[];
};
