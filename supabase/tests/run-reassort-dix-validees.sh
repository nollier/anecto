#!/usr/bin/bash
# Exerce le réassort sur une base jetable. PostgreSQL local, rôle postgres.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
db="reassort_dix_validees_test"

psql_as() {
  sudo -u postgres psql -v ON_ERROR_STOP=1 "$@"
}

cleanup() {
  sudo -u postgres psql -d postgres -c "drop database if exists ${db};" >/dev/null || true
}
trap cleanup EXIT

psql_as -d postgres -c "drop database if exists ${db};" >/dev/null
psql_as -d postgres -c "create database ${db};" >/dev/null
psql_as -d "$db" -f "$root/supabase/tests/reassort_fixtures.sql" >/dev/null
psql_as -d "$db" -f "$root/supabase/migrations/20261130180000_reassort_dix_validees.sql" >/dev/null
psql_as -d "$db" -f "$root/supabase/tests/reassort_dix_validees.sql"
echo "réassort : scénarios SQL ok"
