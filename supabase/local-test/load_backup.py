"""Load a JSON backup (exported from the live site) into the local test DB.

Replaces the seed rows so the local copy mirrors live exactly. Triggers and
FK checks are suspended during the load (session_replication_role=replica),
so the order of tables does not matter. TEST USE ONLY.
usage: python3 -I supabase/local-test/load_backup.py backups/<file>.json
"""
import json, subprocess, sys

PSQL = ['/opt/homebrew/opt/postgresql@17/bin/psql', '-h', '127.0.0.1', '-p', '54399',
        '-U', 'postgres', '-d', 'bfa', '-v', 'ON_ERROR_STOP=1', '-q', '-At']
SKIP = {'audit_log', 'profiles', 'match_drafts'}  # history/accounts: not needed

def psql(sql):
    return subprocess.run(PSQL, input=sql, text=True, capture_output=True, check=True).stdout

data = json.load(open(sys.argv[1]))['tables']
tables = [t for t, rows in data.items() if t not in SKIP]
cols = {}
for t in tables:
    out = psql(f"select column_name from information_schema.columns where table_schema='public' "
               f"and table_name='{t}' and is_generated='NEVER' and identity_generation is null order by ordinal_position;")
    cols[t] = [c for c in out.split('\n') if c]

parts = ["begin;", "set session_replication_role = replica;"]
parts.append("truncate " + ", ".join(tables) + " cascade;")
for t in tables:
    rows = data[t]
    if not rows:
        continue
    c = [x for x in cols[t] if x in rows[0]]
    collist = ", ".join(c)
    payload = json.dumps(rows, ensure_ascii=False).replace("$json$", "")
    parts.append(f"insert into {t} ({collist}) select {collist} "
                 f"from jsonb_populate_recordset(null::{t}, $json${payload}$json$::jsonb);")
# Stub accounts for every author id, so later writes by them pass the FKs.
ids = sorted({r.get('created_by') for t in tables for r in data[t] if r.get('created_by')}
             | {p['id'] for p in data.get('profiles', [])})
if ids:
    parts.append("insert into auth.users (id, email) values " +
                 ", ".join(f"('{i}', 'user-{i[:8]}@test.local')" for i in ids) +
                 " on conflict do nothing;")
    for p in data.get('profiles', []):
        parts.append(f"insert into profiles (id, display_name, role) values ('{p['id']}', "
                     f"'{(p.get('display_name') or '').replace(chr(39), '')}', '{p['role']}') "
                     f"on conflict (id) do update set role = excluded.role;")
parts.append("set session_replication_role = origin;")
parts.append("commit;")
psql("\n".join(parts))
for t in tables:
    n = psql(f"select count(*) from {t};").strip()
    flag = '' if int(n) == len(data[t]) else f'  <-- expected {len(data[t])}'
    print(f"{t:26} {n}{flag}")
