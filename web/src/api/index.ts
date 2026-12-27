// The rest of the app imports from here and never cares if it's mock or real.
import { USE_MOCK } from '../config';
import { mockApi } from './mock';
import { realApi } from './real';

export const api = USE_MOCK ? mockApi : realApi;
export type * from './types';
