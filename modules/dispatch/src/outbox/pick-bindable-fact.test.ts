import { expect, test } from 'bun:test';
import type { Fact } from '@boxxy/model';
import { pickBindableFact } from './pick-bindable-fact.ts';

test.each<{ name: string; fact: Fact; offered: boolean }>([
  {
    name: 'a report sent to the reporter',
    fact: {
      sequence: 4,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'report.sent',
      try: false,
      key: 'landed',
      report: 'landed',
      value: {},
      reporter: 'chat-message',
    },
    offered: true,
  },
  {
    name: 'a report sent to another reporter',
    fact: {
      sequence: 4,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'report.sent',
      try: false,
      key: 'landed',
      report: 'landed',
      value: {},
      reporter: 'pager',
    },
    offered: false,
  },
  {
    name: 'a report of a try',
    fact: {
      sequence: 4,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'report.sent',
      try: true,
      key: 'landed',
      report: 'landed',
      value: {},
      reporter: 'chat-message',
    },
    offered: false,
  },
  {
    name: 'an item.held fact',
    fact: {
      sequence: 4,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'item.held',
      try: false,
      reason: 'attempts used up',
      key: null,
    },
    offered: true,
  },
  {
    name: 'an item.ended fact of a try',
    fact: {
      sequence: 4,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'item.ended',
      try: true,
      reason: 'merged',
      value: null,
    },
    offered: false,
  },
  {
    name: 'a run.retried fact',
    fact: {
      sequence: 4,
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      type: 'run.retried',
      try: false,
      key: 'build/1',
      by: 'owner',
    },
    offered: false,
  },
])('it offers the reporter $name: $offered', (row) => {
  expect(pickBindableFact(row.fact, 'chat-message') !== null).toBe(row.offered);
});
