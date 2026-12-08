#!/bin/bash
# Rebuild the local test DB from scratch: stubs + migrations 0001–0016 + the
# live data backup. Leaves it exactly like the live site before 0017.
set -e
BIN=/opt/homebrew/opt/postgresql@17/bin
cd "$(dirname "$0")/../.."
$BIN/dropdb -h 127.0.0.1 -p 54399 -U postgres --if-exists bfa
$BIN/createdb -h 127.0.0.1 -p 54399 -U postgres bfa
supabase/local-test/apply.sh supabase/local-test/00_supabase_stubs.sql supabase/migrations/00{01,02,03,04,05,06,07,08,09,10,11,12,13,14,15,16}_*.sql | grep -v '^ok' || true
python3 -I supabase/local-test/load_backup.py "${1:-backups/bfa-backup-2026-12-08.json}" | grep -- '<--' || echo "backup loaded: all row counts match"
