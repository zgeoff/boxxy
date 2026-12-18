# Item sources

A deployment declares a source to turn an outside event into items. A plug-in's server part, its
feed, reads the outside system and hands each event to the server as a payload. The server runs the
live version's sources on that payload in the evaluator, and files the items they return. boxxy
never interprets an event and never stores one: an event is a name and a payload.

```mermaid
flowchart LR
    outside[Outside system] --> feed[Plug-in feed]
    feed -->|"deliver(payload)"| server[Server]
    server -->|"payload, live keys"| source["Source, in the evaluator"]
    source -->|Filings| server
    server -->|"Items, item.filed"| store[(Work store)]
    server -->|"filed, retry or refused"| feed
```

Read [flow replay](./flow-replay.md#the-filed-flow) for how the server routes a filing,
[deployment versions](../deployment/versions.md#admission-and-live-contracts) for the check that a
source has a feed, and
[evaluator isolation](../deployment/evaluator-isolation.md#evaluator-failures) for the time limit a
source runs under.

## Declaring an event, a source and a feed

A plug-in declares the events its server part feeds in its main entry, and feeds them from its
`/server` entry, one feed per event name. A deployment declares a source on an event. The source's
`file` gets the parsed payload, the time of the delivery and `live`, the keys of the open items that
this source filed, oldest filing first. A source that finds its key in `live` returns nothing, which
makes a repeated payload harmless.

A feed starts once, when the server starts, and returns at once. It hands each payload to `deliver`,
and `deliver` answers with one of three values:

| Answer    | Meaning                                                                               |
| --------- | ------------------------------------------------------------------------------------- |
| `filed`   | every source on the event ran; `items` holds the keys that are new, and may be empty  |
| `retry`   | the payload can pass later: no live version, a timeout, a lost evaluator or the store |
| `refused` | the payload fails again until the deployment or the plug-in changes                   |

A feed sends a `retry` payload again, and may send any payload more than once. `deliver` never
rejects, and after the server stops it answers `retry`.

## One delivery

The server handles one delivery at a time, and takes the live version once at its start. Every
source and every route of that delivery runs on that version, so a version put during the delivery
changes nothing for it. A delivery fires every source of the live version on the event, one after
another. It fires no source of a draft.

For each source the server:

1. Reads the `live` keys from the store, so the source sees the items that earlier sources of the
   delivery filed.
2. Fires the source in the evaluator. The evaluator parses the payload with the event's schema
   before it calls `file`, and checks that `file` returned a list of filings. A failed parse is
   `payload-refused`. A throw or a malformed return, such as a filing whose `fields` hold more than
   JSON data, counts as `file` throwing.
3. Skips each filing whose key the store holds, whether or not that item has ended, and routes the
   rest outside the transaction, as a person's filing is.
4. Writes the whole batch in one transaction. It checks each key again, so a key that a person filed
   during the routing files nothing, and writes each item through the write that `item.file` uses,
   with `filedBy: { by: 'source', source }`. When any filing of the batch is refused, none commit.

The item then follows the live version like any item a person files. A feed's filings skip the
[middleware](../system/access-control.md#caller-identity): a delivery is no call, and the feed is
code that the server install supplies. The `filedBy` field records where the item came from.

The evaluator's time limit caps each fire and each route. A call that passes the limit goes through
the same retry as a filing's route, at most 3 timeouts in all. A source that fails files nothing for
the event, and stops no other source.

## Failures and answers

The server answers a delivery once every source has committed or failed, with the first answer that
fits. `retry` wins over `refused`, and `refused` over `filed`.

- `retry` means no version is live, an evaluator request timed out, the evaluator was lost, or the
  store failed. A lost evaluator is the `evaluator-lost` fault, kept apart from a flow that threw.
- `refused` means the payload can't be sent to the evaluator because it holds a value that can't be
  cloned, such as a function. It also means the payload failed its schema, `file` threw or returned
  a malformed list, a filing named an unknown item type, or a route failed another way.
- `filed` means every source ran. It holds no items when none were new or no source waits on the
  event.

The server logs each source that failed, with the event, the source and the reason, and leaves the
payload out of the log because it can't tell whether the payload holds a secret.

## Checking and starting

A version's put fails with `source-never-fires` when no hosted plug-in feeds the event of one of its
sources, for a commit and for a draft. A source on a schedule fails the same way, because the server
fires no schedule. `boxxy check` counts an event as fed when one of the deployment's plug-ins
declares it, and faults two plug-ins that declare one event as a `duplicate`.

The server refuses to start when two plug-ins declare one event, or when a plug-in's declared events
and its feeds differ. It starts the feeds after its background loops, so a feed's first delivery
meets a running server. On stop, it closes the deliverer first, stops each feed, and finishes the
delivery in hand. A feed that throws while it starts stops the feeds already started and fails the
start.

## What the server keeps

The server stores no event, no feed position and no state for a source. `live` comes from the items
in the store: the open items whose `filed_by` column names the source. A feed that needs a position
keeps it itself. After a restart the feed sends again, and the sources file nothing for payloads
they have seen.
