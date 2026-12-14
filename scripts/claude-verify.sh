#!/usr/bin/env bash
# Claude Code Stop hook (.claude/settings.json): before Claude hands work back,
# run every check and test suite if the working tree changed since the last
# green run. A failure blocks the stop (exit 2) and sends the failing output
# to Claude, which then tries to fix it. If Claude stops again while still
# failing, the hook lets it go (stop_hook_active) so it can report instead of
# looping forever.
set -uo pipefail

input="$(cat)"
if printf '%s' "$input" | grep -Eq '"stop_hook_active"[[:space:]]*:[[:space:]]*true'; then
  exit 0
fi

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root" || exit 0

# Fingerprint of every change vs HEAD: tracked diffs plus untracked files.
fingerprint() {
  {
    git diff HEAD --binary
    git ls-files -o --exclude-standard -z | while IFS= read -r -d '' f; do
      printf '== %s\n' "$f"
      cat -- "$f" 2>/dev/null
    done
  } | shasum -a 256 | cut -d' ' -f1
}

if [ -z "$(git status --porcelain)" ]; then
  exit 0 # nothing changed
fi
stamp="$(git rev-parse --git-path claude-verified)"
fp="$(fingerprint)"
if [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$fp" ]; then
  exit 0 # already verified this exact state
fi

log="$(mktemp)"
trap 'rm -f "$log"' EXIT
export FORCE_COLOR=0 CI=1

fail() {
  {
    echo "Handoff blocked: $1 failed. Fix it (or, if the intended behavior changed, update the tests and say so), then finish again."
    echo "Command: $2"
    echo "--- last 80 lines ---"
    tail -n 80 "$log"
  } >&2
  exit 2
}

step() {
  local name="$1" dir="$2"
  shift 2
  if ! (cd "$dir" && "$@") >"$log" 2>&1; then
    fail "$name" "(cd $dir && $*)"
  fi
}

step "frontend type check" "$root" npx tsc -b
step "frontend test type check" "$root" npm run --silent typecheck:tests
step "frontend tests" "$root" npm test --silent
step "backend type check" "$root/server" npm run --silent typecheck

# The backend suite needs the test Postgres (from `npm start`).
db_url="${TEST_DATABASE_URL:-postgresql://postgres:postgres@localhost:5432/teamtracker_test}"
if ! node -e '
  const u = new URL(process.argv[1]);
  require("net").connect(Number(u.port || 5432), u.hostname)
    .on("connect", () => process.exit(0))
    .on("error", () => process.exit(1));
' "$db_url" >"$log" 2>&1; then
  echo "The backend tests need Postgres, and it isn't reachable at $db_url." >"$log"
  echo "Start it with \`npm start\` at the repo root (or \`docker compose up -d\` in server/)." >>"$log"
  fail "backend tests" "(database unreachable)"
fi
step "backend tests" "$root/server" npm test --silent

echo "$fp" >"$stamp"
echo '{"systemMessage":"All checks and test suites passed."}'
exit 0
