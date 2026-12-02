import type { Concept } from '@boxxy/model';
import { defineSignal, getDesignMode } from '@boxxy/model';
import { z } from 'zod';

export const pool: Concept = {
  name: 'pool',
  version: 2,
  signals: [
    defineSignal({
      name: 'oldest',
      params: z.object({}),
      value: (item) => item.filedAt,
    }),
  ],
  filterFields: [
    { name: 'phase', value: (item) => item.phase },
    { name: 'kind', value: (item) => item.kind },
    { name: 'repo', value: (item) => item.repo },

    { name: 'designMode', value: (item) => getDesignMode(item.fields) },
  ],
};
