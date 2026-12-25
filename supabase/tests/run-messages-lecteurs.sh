#!/usr/bin/bash
# Exerce la file des messages de lecteurs sur une base jetable. PostgreSQL local, rôle postgres.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
db="messages_lecteurs_test"

psql_as() {
  sudo -u postgres psql -q -v ON_ERROR_STOP=1 "$@"
}

cleanup() {
  sudo -u postgres psql -d postgres -c "drop database if exists ${db};" >/dev/null || true
}
trap cleanup EXIT

psql_as -d postgres -c "drop database if exists ${db};" >/dev/null
psql_as -d postgres -c "create database ${db};" >/dev/null
psql_as -d "$db" -f "$root/supabase/tests/messages_lecteurs_fixtures.sql" >/dev/null
psql_as -d "$db" -f "$root/supabase/migrations/20261225220711_messages_lecteurs.sql" >/dev/null
psql_as -d "$db" -f "$root/supabase/migrations/20261225230000_alerte_immediate_messages.sql" >/dev/null
psql_as -d "$db" -f "$root/supabase/tests/messages_lecteurs.sql"
echo "messages des lecteurs : scénarios SQL ok"
