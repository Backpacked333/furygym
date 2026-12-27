#!/usr/bin/env bash
# The local demo database, in a form a plain Postgres can load after prepare.sql.
set -euo pipefail
docker exec supabase_db_hyroxgym pg_dump -U supabase_admin -n public -n private -n auth --no-owner --no-publications postgres | sed '/^\\\(un\)\{0,1\}restrict/d'
