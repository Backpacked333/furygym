#!/usr/bin/env bash
# Fills the LOCAL database with a gym that looks lived in, for showing and recording the product.
# Every person, payment and result is made up. Never point this at a real database.
#
#   pnpm db:start && demo/load.sh
#
# Sign in as owner@, coach@ or alex@furyco.test with the password in supabase/seed.sql.
set -euo pipefail
cd "$(dirname "$0")/.."
sql() { docker exec -i supabase_db_furygym psql -qAt -U postgres -v ON_ERROR_STOP=1 "$@"; }

pnpm exec supabase db reset --no-seed >/dev/null 2>&1
# It should be just before the 9 AM class whenever this runs: people arriving, a day still ahead.
zone=$(sql -c "select name from (values ('America/Chicago',1),('America/New_York',2),('America/Los_Angeles',3),('Pacific/Honolulu',4),
  ('Pacific/Auckland',5),('Australia/Sydney',6),('Asia/Tokyo',7),('Asia/Shanghai',8),('Asia/Bangkok',9),('Asia/Dhaka',10),('Asia/Karachi',11),
  ('Asia/Dubai',12),('Africa/Nairobi',13),('Africa/Cairo',14),('Europe/Paris',15),('Europe/London',16),('Atlantic/Azores',17),
  ('Atlantic/South_Georgia',18),('America/Sao_Paulo',19),('America/Halifax',20),('Pacific/Guadalcanal',21)) z(name,n)
  order by abs(extract(epoch from (now() at time zone name)::time - time '08:40')), n limit 1")
sql -c "update public.gyms set timezone = '$zone' where is_default" >/dev/null
sed "s#America/Chicago#$zone#g" supabase/seed.sql | sql >/dev/null
sql < demo/data.sql
echo "Demo gym ready. Its clock is set to $zone."
