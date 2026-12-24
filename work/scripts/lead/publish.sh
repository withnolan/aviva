#!/usr/bin/env bash
# Publish the branch: push, pull request into main, merge (never deletes the branch), wait until the live site has it.
#   work/scripts/lead/publish.sh "Title" body.md     (the user gave standing permission: decision #59)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"; R=repos/RelentlessYunn/aviva; B=$(git branch --show-current)
[ -z "$(git status --porcelain)" ] || { echo "commit first"; exit 1; }
[ "$B" != main ] || { echo "not from main"; exit 1; }
node work/scripts/lead/boot-check.mjs | tail -1 | grep -q 'errors: \[\]$' || { echo "boot check failed"; exit 1; }
node work/scripts/lead/linkcheck.mjs | tail -1 | grep -q 'all good' || { echo "broken links"; exit 1; }
git push -q -u origin "$B"; SHA=$(git rev-parse HEAD)
N=$(gh api $R/pulls -X POST -f title="$1" -f head="$B" -f base=main -F body=@"$2" --jq .number)
for i in 1 2 3 4 5 6; do [ "$(gh api $R/pulls/$N --jq .mergeable)" = true ] && break; sleep 3; done
gh api -X PUT $R/pulls/$N/merge -f merge_method=merge -f sha="$SHA" --jq .message
git fetch -q origin main && git merge -q --ff-only origin/main && git push -q origin "$B"
M=$(git rev-parse HEAD); echo "https://github.com/withnolan/aviva/pull/$N"
for i in $(seq 1 12); do S=$(gh api "$R/deployments?environment=github-pages&sha=$M&per_page=1" --jq '.[0].id // empty'); [ -n "$S" ] && [ "$(gh api $R/deployments/$S/statuses --jq '.[0].state')" = success ] && { echo LIVE; exit 0; }; sleep 6; done
echo "merged, but the live site is not confirmed yet"; exit 1
