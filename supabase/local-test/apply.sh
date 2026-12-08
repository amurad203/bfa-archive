#!/bin/bash
# Apply SQL files to the local test database (plain PostgreSQL, port 54399).
# usage: supabase/local-test/apply.sh file.sql [file.sql ...]
PSQL=/opt/homebrew/opt/postgresql@17/bin/psql
for f in "$@"; do
  if out=$("$PSQL" -h 127.0.0.1 -p 54399 -U postgres -d bfa -v ON_ERROR_STOP=1 -q -f "$f" 2>&1); then
    echo "ok   $(basename "$f")"
  else
    echo "FAIL $(basename "$f")"; echo "$out" | grep -v '^NOTICE' | head -8; exit 1
  fi
done
