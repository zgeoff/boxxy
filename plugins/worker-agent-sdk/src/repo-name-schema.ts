import { z } from 'zod';

// An `owner/name` pair, such as `acme/widgets`, which the worker uses as a path under its root.
export const repoNameSchema = z
  .string()
  .regex(/^(?!\.\.?\/)[\w.-]+\/(?!\.\.?$)[\w.-]+$/u, 'a repo is an owner/name pair');
