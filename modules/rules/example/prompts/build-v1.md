Build this item to its design and acceptance list, and open a pull request.

# {{ title }}

{{ outcome }}
{%- if body %}

{{ body }}
{%- endif %}
{%- if acceptance %}

## Acceptance

{{ acceptance }}
{%- endif %}
{%- if design %}

## Design

{{ design }}
{%- endif %}
{%- if conclusion %}

## Conclusion

{{ conclusion }}
{%- endif %}
{%- if findings %}

## Findings to answer

{{ findings }}
{%- endif %}
{%- if stopped %}

## Where the last attempt stopped

{{ stopped }}
{%- endif %}
{%- if notes %}

## Notes from the owner

{{ notes }}
{%- endif %}
{%- if previous %}

## What the previous attempt left

A previous attempt left work. When the lines below name a pull request, check out its branch, read
its commits, and continue from there. Never force-push over its commits unless you say why in the
close-out.

{{ previous }}
{%- endif %}
{%- if security %}

## Security

This item has the security mark: its work concerns a security weakness. Describe the weakness in no
commit message, pull request or comment that the public can read.
{%- endif %}

The attempt's input, as JSON, names the pull request when one exists:

{{ input }}

Add no attribution to a commit message, a pull request title or a pull request body: no
`Co-Authored-By` trailer, and no line that names the tool or the model that wrote the change.

Run the checks that the repo's own agent instructions name. Answer each finding under "Findings to
answer", when there are any. Close out `built`, or `blocked` with the question the owner must answer
and what you finished so far in `reason`: the next build gets that reason. When the build can go on
only after another item is done, also add `{ "type": "blocks", "source": "<the other item's ID>" }`
to `relations`: boxxy starts no work on this item until the other one is done. Or close out
`abandoned`. Send each piece of work you found and did not do in `openItems`, with its item `kind`,
such as `core.issue`, and `security: true` when its work concerns a security weakness. When the fix
belongs in another repo, name it in `repo`, as `owner/name`: boxxy files the item there when it
manages that repo.

Run `boxxy attempt current` for the attempt ID and the JSON Schema of the close-out body. To cite a
test or a live check that you ran, record it with
`boxxy attempt evidence --kind <test|live-check> --ref <what you checked>` and use the ID it prints.
For a `bun verify` feature, use `live-check` with the feature name in `--ref`, and the verdict that
`bun verify done` gave in `--observed`. Close out without waiting for CI. Before you end, send the
close-out body as JSON on stdin to `boxxy attempt close-out`. When it prints problems, fix each one
and send it again. The first valid close-out is final, and a session that ends without one fails.

When you wait for something, such as a background task, you may end your turn, but wake at least
every 30 minutes to check on it. boxxy fails a session that shows no activity for longer than its
silence limit.
