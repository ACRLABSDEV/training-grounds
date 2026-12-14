# ChatGPT feasibility research

## Built

Wrote FINDINGS.md covering all six questions. Recommend desktop practice and ChatGPT coaching from a player-selected report.

## How it was checked

Read COMMON.md, DESIGN.md and research.md. Used official web search and OpenAI developer docs MCP search and fetch. Reviewed the linked sources against the six questions, including the distinction between submission sizes and runtime limits. No build or test suite was requested.

Exact final content check, run from trainer/research:

```sh
python3 - <<'PY'
import re, pathlib
body, refs = pathlib.Path('FINDINGS.md').read_text().split('## Sources')
ids = set(re.findall(r'^\[(\d+)\]:', refs, re.M))
claims = [p for p in body.splitlines() if p and not p.startswith('#')]
assert len(body.split()) <= 600
assert all(re.match(r'^(?:- )?\*\*(from the docs|inferred)\*\*', p, re.I) and re.search(r'\]\[\d+\]',p) for p in claims)
assert set(re.findall(r'\]\[(\d+)\]', body)) == ids and pathlib.Path('../docs/DESIGN.md').is_file()
print(len(body.split()), len(claims), len(ids))
PY
```

Passed with `554 14 11` (whitespace tokens before Sources, labeled and cited entries, distinct source references). The check verifies reference matching, not remote availability. During editing I briefly created FINDINGS.md.bak and moved it back before the final check. Only the requested documents remain.

## Gaps

No documented guarantee found for key or wheel delivery, shortcut suppression, pointer lock, exclusive fullscreen, WebGL2, WebAssembly or the runtime asset budget. Personal account eligibility for a custom MCP server is unconfirmed. Absence of documentation does not prove a feature is blocked.

## Assumptions

Used the design’s desktop default. Assume the player can paste selected results for coaching. No plugin entitlement assumed.

## Contract changes

None.

## Needs

None for research. Reconsider embedding only with the client and hardware evidence specified in FINDINGS.md.

## Not done

No prototype, account inspection, hosting, input capture, graphics test or performance measurement. This was a documentation review.
