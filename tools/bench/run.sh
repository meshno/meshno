#!/bin/sh
# Runs a bench script against the devices on this machine's USB: `npm run bench -- status`.
# The site's TypeScript is bundled first, as Node runs only some of it as it stands.
set -e
name="$1"
shift
npx rolldown "tools/bench/$name.ts" --platform node --format esm -d .bench -e @playwright/test > /dev/null
node ".bench/$name.js" "$@"
