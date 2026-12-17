#!/usr/bin/bash
# Exerce le push admin « nouveau compte » sur une base jetable. PostgreSQL local, rôle postgres.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
db="push_admin_test"

psql_as() {
  sudo -u postgres psql -q -v ON_ERROR_STOP=1 "$@"
}

cleanup() {
  sudo -u postgres psql -d postgres -c "drop database if exists ${db};" >/dev/null || true
}
trap cleanup EXIT

psql_as -d postgres -c "drop database if exists ${db};" >/dev/null
psql_as -d postgres -c "create database ${db};" >/dev/null
psql_as -d "$db" -f "$root/supabase/tests/push_admin_fixtures.sql" >/dev/null
psql_as -d "$db" -f "$root/supabase/migrations/20261217090000_push_admin_nouveau_compte.sql" >/dev/null
psql_as -d "$db" -f "$root/supabase/tests/push_admin_nouveau_compte.sql"
echo "push admin : scénarios SQL ok"
