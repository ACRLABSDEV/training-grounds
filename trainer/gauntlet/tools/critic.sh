#!/bin/sh
name="$1"; promptfile="$2"
runs="/Users/quanta/forever/trainer/.runs"
out="$runs/critic-$name.out"
date "+started %H:%M:%S" > "$runs/critic-$name.status"
cd /Users/quanta/forever/trainer || exit 9
env -u CLAUDECODE -u CLAUDE_CODE_ENTRYPOINT claude -p "$(cat "$promptfile")" --allowedTools Bash Read Write Edit Glob Grep --permission-mode acceptEdits --output-format text < /dev/null > "$out" 2>&1
code=$?
date "+finished %H:%M:%S exit $code" >> "$runs/critic-$name.status"
grep -i -m2 -E "usage limit|hit your .* limit|rate limit|limit reached" "$out" | cut -c1-200 >> "$runs/critic-$name.status"
exit $code
