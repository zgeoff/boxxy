# Close-outs

A close-out is the typed outcome of an attempt. The agent writes most close-outs, and writes only
what only it knows, such as how its work ended and the work it found and did not do
([decision 0009](../../decisions/0009-close-outs-hold-what-only-the-agent-knows.md)). boxxy reads
everything else from facts: commits, pull requests, CI results, review findings, tokens and time.
Two close-outs have no agent behind them. The runner writes the merge close-out from the job's
finish, and the server builds the review close-out from the review tool's raw result. A close-out
has no free-text `learnings` or `intent` field, because nothing would act on either field.

Each phase kind brings its own close-out type, a parser for it, and a settle rule that turns a
parsed close-out into an outcome and a list of effects. The parser runs when the agent sends the
close-out, and the settle runs when the attempt ends. For how `attempt.closeOut` answers each call,
read [close-outs and their limits](./attempts.md#close-outs-and-their-limits). For how settle
applies the effects, read [settle](./attempts.md#settle).

## The phase kinds

boxxy has seven phase kinds: `triage`, `design`, `build`, `review`, `verify`, `merge` and `live`.
For their order, read [the pipeline](./pipeline.md#phases-and-edges). Each item runs the ones its
rules file sets. `phaseKinds` in `modules/closeout/` lists every kind that needs no port, for the
rules loader. The server adds the review phase kind, because the review's parser and settle read
through its review gate. `libs/model/src/closeouts/types.ts` holds each close-out body and each
phase input. For the live close-out, read [the live phase kind](./pipeline.md#the-live-phase-kind).

## How a parser reads a close-out

Each parser runs these steps. When a step fails, the parser returns every problem that step found
and skips the steps after it:

1. Drop each friction entry with no target, and count it in `frictionDropped`. The parser ignores a
   count the agent sends.
2. Check the body against the phase's schema. Every schema problem comes back, with its path in the
   body as sent.
3. Build the stored body, and check the phase's rules, such as `no-acceptance`.
4. Measure the stored body. A body over 120,000 bytes is `too-large`, so the `closed_out` fact
   always fits one outbox item. `closeOutLimits` in `modules/closeout/` holds the limit.

The parser cuts no list. A cut finding or open item would be work lost with no count, and the byte
limit already bounds the fact. Each parser also returns `jsonSchema`, which `attempt.current` passes
to the session. For every kind but review, it is the schema of the body the agent sends. For review,
it is the schema of the body the server builds, because the session sends the review tool's raw
result.

## What each parser refuses and each settle asks for

The triage, design and build parsers also refuse an acceptance tag that the rules file's
`criterionTags` doesn't list, both in `set.acceptance` and in an open item's `acceptance`.

| Phase  | The parser refuses                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The settle                                                                                                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| triage | `accepted` that leaves the item with no acceptance list, unless the item goes next to a design step that no gate can skip ([derived item state](./pipeline.md#derived-item-state)); a `split` with no part; an unknown item, kind or relation type, the kind of each part of a `split` among them; a relation to the item itself; a relation named twice, counting the `duplicate-of` relation of a `duplicate`; a design mode set to `agent` on an `attended` item | succeeded. Asks to set the kind, the design mode, the acceptance list, numbered from `a1`, and the body, to add each relation, to file each part of a `split`, and to close a `duplicate`, `declined` or `split` item |
| design | an open item of a kind the rules lack; an open item key given twice; a `blocks` or `blockedBy` entry that names neither `item` nor the key of another open item; open item links that make a loop                                                                                                                                                                                                                                                                   | `designed`: succeeded. Asks to file each open item, to add each open item link, and to set the acceptance list, numbered from `a1`. `blocked`, `abandoned`: failed, with the outcome as the failure                   |
| build  | a criterion the item lacks; evidence of another attempt; `built` with a criterion that has no evidence; a `check` or `verdict` citation that is stale ([close-outs and their limits](./attempts.md#close-outs-and-their-limits)); an open item of a kind the rules lack; a relation that fails the triage checks                                                                                                                                                    | as design. Asks to file each open item, and, when `built`, to add the cited evidence to the acceptance list                                                                                                           |
| review | a body that is not the `ReviewCloseOut` the server built from the gate's reading                                                                                                                                                                                                                                                                                                                                                                                    | passed: succeeded `passed`. Blocked on open findings: succeeded `changes-requested`. Any other reading: failed, with the failure `review-failed`                                                                      |
| verify | a body that names its own `session`; the parser copies `session` from the attempt's input                                                                                                                                                                                                                                                                                                                                                                           | `verified`, `failed`: succeeded, because the grader graded the work. `blocked`, `abandoned`: failed, with the outcome as the failure                                                                                  |
| merge  | a body with a field that `MergeCloseOut` lacks, or one that lacks a field other than `signoff` and `sentBack`, which default to null                                                                                                                                                                                                                                                                                                                                | `merged`: succeeded. Asks to record the merge of the input's pull request. Any other outcome: failed, with the outcome as the failure                                                                                 |

A blocked or abandoned design, build or verify fails, so it never reads as done work and no session
is kept for it. Its failure is the outcome name. The engine reads some failure names, such as
`usage-limit`, and the agent's free-text reason could match one, so the reason stays in the
close-out. The settles of triage, design, build and verify also ask to record each friction entry as
a proposal. Review, merge and live close-outs carry no friction. When the rules map the outcome to a
hold, settle withholds each effect that changes the item, as [settle](./attempts.md#settle) says.

## The build close-out

The build close-out holds `result`, `criteria`, `openItems`, `friction` and `frictionDropped`, which
the parser sets, and may carry `relations`.

- **`result`** records how the attempt ended, from the agent's side. It never records a merge or a
  green build, because boxxy reads those from GitHub and CI.
- **`criteria`** cites evidence for each acceptance line. Each line of an item's acceptance list
  holds an ID, its text, the IDs of its evidence and optional tags. For the citations the server
  checks, read [the build close-out](./pipeline.md#the-build-close-out). boxxy never reads the
  evidence to decide that an item is done ([derived item state](./pipeline.md#derived-item-state)).
- **`openItems`** lists work the agent found and did not do. Each entry holds `kind`, `title`,
  `body`, an optional `security` and an optional `acceptance` list. `kind` is any item kind the
  rules know, and the parser refuses another as `unknown-kind`. `security: true` gives the filed
  item the [security mark](./pipeline.md#what-an-item-records). Settle files each entry through the
  dedupe that [close-outs and their limits](./attempts.md#close-outs-and-their-limits) describes.
  When an entry matches an open item, settle files nothing, and the `settled` fact lists the
  existing item. An item filed from an open item holds the attempt that reported it in
  `foundInAttempt`.
- **`relations`** have the shape and the checks of the triage field. A build that waits on other
  work records `{ type: 'blocks', source }`, and the item waits on that work.
- **`friction`** lists what slowed the agent. Each entry has a target: a skill, a rule, a lint, an
  `AGENTS.md` file or a tool, and settle records it as a proposal against that target. The parser
  drops an entry with no target, because a complaint with nowhere to go becomes backlog that nobody
  acts on.

## The design close-out

The design close-out holds `{ text, location }`. `text` is the whole design in markdown, code blocks
included, and the close-out's size limit bounds it. `location` points at a doc in the repo, or is
null. A design close-out stored with `summary` in place of `text` reads as `text`, with no change to
the stored data.

A `designed` result may also carry `conclusion`, in markdown. It holds the answers of an item that
asks questions, such as an investigation, and the design holds how the session found them.
`conclusion` holds one character or more, and the close-out's size limit bounds it. The next build
gets it in its input beside the design, or null when the design has none.

A design can start on an item with no acceptance list. When a later phase needs a list and the item
has none, the item derives `idea` ([derived item state](./pipeline.md#derived-item-state)). So a
`designed` result may carry `set.acceptance`, which has the shape of the triage field and replaces
the item's list, and `openItems`, which has the shape of the build field. The settle records the new
list in a `boxxy.item.edited` fact with the attempt in `byAttempt`, and files each open item through
the same dedupe. A `blocked` or `abandoned` result carries neither, and the parser refuses one that
does, because a blocked design waits on the owner's answer and the next design attempt sends its own
list and open items. A blocked design's `reason` holds the question and what the design settled so
far, because the next design gets that reason in its input.

A `designed` or `blocked` result may carry `relations`, with the shape and the checks of the triage
field. A design that waits on other work records `{ type: 'blocks', source }`. An `abandoned` result
carries none.

### Ordering the work a design splits out

A `relations` entry must name an item that exists already, so a design orders the work it splits out
on its open items. Each open item of a `designed` result may carry `key`, `blocks` and `blockedBy`.
`key` is lowercase letters, digits and hyphens. `blocks` lists the items that wait on this one, and
`blockedBy` the items this one waits on. An entry names the designed item as `item`, and another
open item of the same close-out by its key. For example, `{ key: 'scaffold', blocks: ['item'] }`
files a scaffold item and makes the designed item wait on it. The parser refuses a key given twice,
an entry that names an unknown key or the open item's own key, and links that make a loop, because a
loop of `blocks` relations holds each of its items for good.

The settle adds each link as a `blocks` relation in the same change that files the open items, so
the designed item derives `blocked` before any pool can pick it. A link to an open item that the
dedupe matched to an existing item points at that item. The settle skips these links, and records
each with its reason in the `settled` fact:

- a link to an open item that filed nothing, such as a title the close-out repeats;
- a link that is live already;
- a link that would close a loop through relations that exist already.

A hold withholds a link to or from the designed item, except a wait of the designed item on an open
item, and keeps a link between two open items. When any link touches the designed item, the dedupe
leaves the designed item out, so an open item with its title still files.

## The triage close-out

A triage close-out may set the kind, the design mode, the acceptance list, the body and the
relations. boxxy handles the item by the result:

| Result        | Carries                                                         | When                                                              | The settle asks                                                                                                                                                                   |
| ------------- | --------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accepted`    | nothing                                                         | boxxy does the work                                               | nothing past `set` and the relations                                                                                                                                              |
| `duplicate`   | `of`, the other item                                            | another item asks for the same work                               | to close the item, with the `duplicate-of` relation                                                                                                                               |
| `declined`    | `reason`                                                        | boxxy refuses the work                                            | to close the item, with the reason                                                                                                                                                |
| `needs-owner` | `question`                                                      | only the owner can decide, such as a choice of scope              | nothing. The rules hold the item until the owner answers ([when an item needs the owner](./pipeline.md#when-an-item-needs-the-owner))                                             |
| `split`       | `openItems`, one part at least, in the shape of the build field | the item holds several pieces of work that can each be done alone | to file each part through the dedupe, and to close the item with the reason `split`. When the close applies, the dedupe leaves the item out, so a part with its title still files |

Each part of a split holds the triage attempt in `foundInAttempt`. The parts get their IDs in the
settle, so no relation draft can name them. The item ends as the rules' edge sets. A hold edge
withholds the close, and the parts still file.

A relation draft `{ type, target }` goes from the item to `target`, and `{ type, source }` goes from
`source` to the item. So `{ type: 'blocks', source }` makes the item wait on `source`
([derived item state](./pipeline.md#derived-item-state)). The settle skips a relation that is live
already. It also skips a `blocks` relation that would close a loop of live `blocks` relations of any
length, because a loop holds each of its items for good, and the owner's `relation.add` refuses the
same loop. A hold edge withholds every relation except a wait on another item,
`{ type: 'blocks', source }`, so a blocked design or build that records the wait still waits after
the owner's retry. The `settled` fact lists each skipped relation with its reason, the
`duplicate-of` relation of a duplicate's close among them.

`set.body` is the whole new body, of 40,000 characters or fewer, and replaces the item's body. The
settle records it in a `boxxy.item.edited` fact with the attempt in `byAttempt`, so the item's
revisions show triage as the author. The launch prompt of each later phase carries the new body. For
the design mode changes a triage may make, read [limits and pools](./pipeline.md#limits-and-pools).

## What each phase gets in its input

Triage, design and build get the item's acceptance list. They also get `stopped`, where the item's
latest attempt of the same phase that closed out stopped: the `question` of a `needs-owner` triage,
or the `reason` of a `blocked` design or build. After any other close-out, `stopped` is null. An
attempt that ended with no close-out, such as at its timeout, is skipped, so its retry still gets
the question.

A build also gets the latest design and its `conclusion`, the item's latest pull request, and
`sentBack`, the latest reason the item came back to build. `sentBack` comes from the newest of
these:

- a review blocked on open findings, with the head it read, the open counts and `answerHint`;
- a failed verify, with the head it graded and the features that failed;
- the owner's send-back at merge, with the head and the findings.

A review gets its round, its cause, the item's pull request and the command to run. A verify gets
the item's pull request, the `session` of its recipe, `fresh` when the recipe sets none, and the
head of the latest succeeded review when that review passed. When the latest review asked for
changes, the head is null.

The [launch prompt](./pipeline.md#the-launch-prompt) carries the design, its conclusion, the
findings, where the last attempt stopped and the notes of the item, so the session needs no command
to read its task.

## The review close-out

The review session sends the review tool's raw result. The server passes it to `ReviewGate.accept`,
and builds the `ReviewCloseOut` from the reading: the round, its cause, the reading and
`unrelatedLines` ([the review](./pipeline.md#the-review)). The review parser then checks that built
body, and the repeat check hashes the raw result.

A review close-out stored before the review gate holds the session's `verdict` and a summary of
noslop's result. The store, the facts and the phase inputs read it as a `ReviewCloseOut`, with no
change to the stored data. pepys reads only its `unrelatedLines`, which comes out null. The review
parser still refuses that shape, so a session can never send it.

| Stored field                              | Read as                                                                                                                                         |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `verdict` `passed`                        | a `passed` reading with no open finding                                                                                                         |
| `verdict` `changes-requested`             | a reading blocked on `open-findings`. Each finding counts as `high`, because the old shape kept no severity and each finding sent the item back |
| the findings' `path`s                     | `findingPaths`, which the next review's `unrelatedLines` reads                                                                                  |
| the findings' titles, places and bodies   | `answerHint`, which the next build's launch prompt shows, because the review tool never held those findings                                     |
| `noslop.head`, `noslop.reviewID`          | the reading's `head` and `ref`                                                                                                                  |
| no round, cause, cost or `unrelatedLines` | `round` and `cause` null, no calls, `unrelatedLines` null                                                                                       |
| `noslop.report`, the counts, `friction`   | dropped. The settle of that review already recorded the friction as proposals                                                                   |
