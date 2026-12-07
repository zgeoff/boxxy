# 0013: One write path per fact

Date: 2026-11-04

## Decision

Each kind of fact has one write path, and every code path that sees the fact calls it. A code path
that reads a fact it is the first to see writes it through that path; it never reads it and moves
on. The [record design](../design/boxxy/record.md) lists the facts.

## Rejected alternatives

| Option                                         | Why not                                                                             |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- |
| one write path that only one code path calls   | when that code path stops running, the fact stops being recorded, and nothing fails |
| each code path writes its own copy of the fact | the copies drift apart, and queries must pick one                                   |
| recover missing facts later by a backfill | a backfill finds the gap only after the measurements built on it are wrong     |

## Why

The review tool records the answer to each finding through one command, and only one code path ran
that command: the merge gate. When the gate switched to a command that reads findings and writes
nothing, answers stopped being recorded, while fixes went on. Since that switch, 2,756 of 2,832
findings have no recorded answer (measured). No check failed, so the gap showed only when a
measurement came out empty. boxxy measures from facts, so a fact that one code path forgets to write
makes every query built on it wrong.
