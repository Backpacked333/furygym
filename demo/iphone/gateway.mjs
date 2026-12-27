// The local backend the filmed iPhone talks to. GitHub's Macs cannot run Docker, so this puts one
// address in front of a plain Postgres and PostgREST: the data API is passed on untouched, sign-in is
// the few calls the app makes, /film starts and stops the simulator's screen recording, and /stage is
// what other people do while the athlete is being filmed.
// For demo data on this machine only. It is not, and must not become, a way to run the product.
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { createServer, request as forward } from "node:http";

const { DEMO_JWT_SECRET: secret, DEMO_PSQL = "psql -d furyco", DEMO_OUT = ".", DEMO_DEVICE = "booted", REST_PORT = "54330", PORT = "54321" } = process.env;
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
export const sign = (claims) => {
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
};
if (process.argv[2] === "key") {
  console.log(sign({ role: "anon", iss: "demo", exp: 4102444800 }));
  process.exit(0);
}

/** One row as JSON. Values go in as psql variables, which quote them. */
function row(sql, values) {
  const [command, ...args] = DEMO_PSQL.split(" ");
  const run = spawnSync(command, [...args, "-qAt", "-v", "ON_ERROR_STOP=1", ...Object.entries(values).flatMap(([k, v]) => ["-v", `${k}=${v}`])], { input: sql, encoding: "utf8" });
  if (run.status) throw new Error(run.stderr);
  return run.stdout.trim() ? JSON.parse(run.stdout.trim().split("\n").at(-1)) : null;
}
const USER = `select json_build_object('id', id, 'aud', 'authenticated', 'role', 'authenticated', 'email', email, 'phone', '', 'app_metadata', raw_app_meta_data,
  'user_metadata', raw_user_meta_data, 'identities', '[]'::json, 'created_at', to_char(created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'updated_at', to_char(created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) from auth.users`;

function session(user) {
  const expires = Math.floor(Date.now() / 1000) + 86_400;
  return {
    access_token: sign({ sub: user.id, aud: "authenticated", role: "authenticated", email: user.email, exp: expires, iat: expires - 86_400, session_id: randomUUID(), user_metadata: user.user_metadata, app_metadata: user.app_metadata }),
    token_type: "bearer", expires_in: 86_400, expires_at: expires, refresh_token: user.id, user,
  };
}

async function auth(url, request, body) {
  if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
    const user = row(`${USER} where email = lower(:'email') and encrypted_password = extensions.crypt(:'password', encrypted_password);`, { email: body.email, password: body.password });
    return user ? [200, session(user)] : [400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }];
  }
  if (url.pathname === "/auth/v1/token") return [200, session(row(`${USER} where id = :'id'::uuid;`, { id: body.refresh_token }))];
  if (url.pathname === "/auth/v1/signup") {
    const user = row(`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
      values ('00000000-0000-0000-0000-000000000000', :'id', 'authenticated', 'authenticated', lower(:'email'), extensions.crypt(:'password', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', :'data', now(), now(), '', '', '', '');
      ${USER} where id = :'id'::uuid;`, { id: randomUUID(), email: body.email, password: body.password, data: JSON.stringify(body.data ?? {}) });
    return [200, session(user)];
  }
  if (url.pathname === "/auth/v1/user") {
    const claims = JSON.parse(Buffer.from(request.headers.authorization.split(".")[1], "base64url"));
    return [200, row(`${USER} where id = :'id'::uuid;`, { id: claims.sub })];
  }
  if (url.pathname === "/auth/v1/logout") return [204, null];
  return [404, { msg: `no ${url.pathname} in the demo` }];
}

let recorder = null;
async function film(url) {
  const name = url.searchParams.get("name")?.replace(/[^\w-]/g, "");
  if (recorder) {
    const done = new Promise((ok) => recorder.once("exit", ok));
    recorder.kill("SIGINT"); // simctl finishes the file on interrupt
    await done;
    recorder = null;
  }
  if (!name) return [200, {}];
  recorder = spawn("xcrun", ["simctl", "io", DEMO_DEVICE, "recordVideo", "--codec=h264", "--force", `${DEMO_OUT}/${name}.mov`], { stdio: ["ignore", "inherit", "pipe"] });
  // It says so once the first frame has been written.
  await new Promise((ok) => { recorder.stderr.on("data", (d) => { process.stderr.write(d); if (`${d}`.includes("Recording started")) ok(); }); setTimeout(ok, 15_000); });
  return [200, {}];
}

const ALEX = "(select id from public.profiles where email = 'alex@furyco.test')";
const AS = (who) => `select set_config('request.jwt.claims', json_build_object('sub', ${who}, 'role', 'authenticated')::text, false);`;
const STAGE = {
  // Somebody gives up their place in the class Alex is waiting for. The database moves Alex up by itself.
  place: `create temp table freed as select b.id, b.user_id, b.session_id from public.bookings b join public.bookings mine on mine.session_id = b.session_id
      and mine.user_id = ${ALEX} and mine.status = 'waitlisted' where b.status = 'booked' limit 1;
    ${AS("(select user_id from freed)")} select 1 from public.cancel_booking((select id from freed));
    select json_build_object('kind', 'waitlist', 'id', s.id, 'title', 'You’re in',
      'body', format('%s, %s. Can’t make it? Cancel in the app.', s.title, to_char(s.starts_at at time zone g.timezone, 'Dy, Mon FMDD "at" FMHH12:MI AM')))
      from public.class_sessions s join public.gyms g on g.id = s.gym_id join public.bookings b on b.session_id = s.id and b.user_id = ${ALEX} and b.status = 'booked'
      where s.id = (select session_id from freed);`,
  // The coach answers the workout Alex has just saved.
  reply: `with log as (select l.id, w.title from public.workout_logs l join public.workouts w on w.id = l.workout_id where l.user_id = ${ALEX} order by l.created_at desc limit 1),
      said as (insert into public.coach_feedback (log_id, coach_id, body) select id, (select id from public.profiles where email = 'coach@furyco.test'),
        'That last set moved well. Depth was the same as the first four, so the weight is yours now. We go up five pounds next week.' from log)
    select json_build_object('kind', 'reply', 'id', id, 'title', 'Your coach replied', 'body', format('About %s.', title)) from log;`,
  // Alex has logged today's workout, unless a film before this one did.
  logged: `insert into public.workout_logs (gym_id, user_id, workout_id, performed_on, rpe, tier, duration_seconds)
      select w.gym_id, ${ALEX}, w.id, w.scheduled_date, 8, 'rx', 3120 from public.workouts w where w.title = 'Squat Day' and w.scheduled_date = public.gym_today(w.gym_id)
        and not exists (select 1 from public.workout_logs l where l.workout_id = w.id and l.user_id = ${ALEX});
    insert into public.workout_log_entries (log_id, user_id, workout_item_id, exercise_id, set_index, load, load_unit, reps, performed_on, is_pr)
      select l.id, l.user_id, i.id, i.exercise_id, x.n, x.load, 'lb', 5, l.performed_on, x.n = 5
      from public.workout_logs l join public.workout_items i on i.workout_id = l.workout_id and i.position = 1, unnest(array[205, 225, 235, 240, 245]) with ordinality x(load, n)
      where l.user_id = ${ALEX} and l.performed_on = public.gym_today(l.gym_id) and not exists (select 1 from public.workout_log_entries e where e.log_id = l.id);
    select json_build_object('id', l.id) from public.workout_logs l where l.user_id = ${ALEX} and l.performed_on = public.gym_today(l.gym_id) limit 1;`,
  // The front desk scans the code on Alex's phone.
  scan: `update public.bookings b set status = 'attended', checked_in_at = now() where id = (select b2.id from public.bookings b2 join public.class_sessions s on s.id = b2.session_id
      where b2.user_id = ${ALEX} and b2.status = 'booked' order by s.starts_at limit 1) returning json_build_object('id', b.id);`,
  // Stripe confirms the newest member's payment.
  paid: `insert into public.memberships (gym_id, user_id, plan_id, status, source, current_period_end, ends_at)
      select p.gym_id, (select id from auth.users order by created_at desc limit 1), p.id, 'active', 'comp', now() + interval '14 days', now() + interval '14 days'
      from public.membership_plans p where p.kind = 'intro' limit 1 returning json_build_object('id', id);`,
};

function simctl(args, input) {
  const run = spawnSync("xcrun", ["simctl", ...args], { input, encoding: "utf8" });
  if (run.status) throw new Error(run.stderr);
}
function stage(url) {
  const step = url.searchParams.get("do");
  if (step === "open") simctl(["openurl", DEMO_DEVICE, url.searchParams.get("url")]);
  else {
    const done = row(STAGE[step], {});
    if (!done) throw new Error(`nothing to do for ${step}`);
    // The same contents our server sends to Apple (apps/web/src/lib/push/message.ts).
    if (done.kind && !process.env.DEMO_NO_SIMULATOR) {
      simctl(["push", DEMO_DEVICE, "com.furyco.athletics", "-"], JSON.stringify({ aps: { alert: { title: done.title, body: done.body }, sound: "default" }, kind: done.kind, id: done.id }));
    }
    return [200, done];
  }
  return [200, {}];
}

createServer((request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (url.pathname.startsWith("/rest/v1/")) {
    const upstream = forward({ host: "127.0.0.1", port: REST_PORT, path: request.url.slice("/rest/v1".length), method: request.method, headers: request.headers }, (answer) => {
      if (answer.statusCode >= 400) console.error(answer.statusCode, request.method, request.url);
      response.writeHead(answer.statusCode, answer.headers);
      answer.pipe(response);
    });
    upstream.on("error", (e) => response.writeHead(502).end(e.message));
    return request.pipe(upstream);
  }
  let raw = "";
  request.on("data", (c) => (raw += c)).on("end", async () => {
    try {
      const [status, body] = url.pathname === "/film" ? await film(url) : url.pathname === "/stage" ? stage(url) : await auth(url, request, raw ? JSON.parse(raw) : {});
      if (status >= 400) console.error(status, request.method, url.pathname);
      response.writeHead(status, { "content-type": "application/json" }).end(body === null ? undefined : JSON.stringify(body));
    } catch (e) {
      console.error(request.method, url.pathname, e.message);
      response.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ msg: "demo backend failed" }));
    }
  });
}).listen(Number(PORT), "127.0.0.1", () => console.log("demo backend ready"));
