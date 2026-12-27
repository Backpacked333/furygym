import { expect, it } from "vitest";
import { gymId, service, signIn } from "./helpers";

const ALEX = "00000000-0000-4000-a000-000000000011";

it("gives a coach the adherence the athlete sees, and tells an athlete nothing", async () => {
  const gym = await gymId();
  const [alex, coach] = [await signIn("alex@furyco.test"), await signIn("coach@furyco.test")];
  const { data: today } = await alex.rpc("gym_today", { p_gym: gym });
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 83 * 86_400_000).toISOString().slice(0, 10);
  const { data: calendar } = await alex.rpc("my_calendar", { p_from: from, p_to: today });
  const due = (calendar as { locked: boolean; log_id: string | null }[]).filter((d) => !d.locked);
  expect(due.length).toBeGreaterThan(0);

  const seen = await coach.rpc("athlete_adherence", { p_gym: gym, p_user: ALEX });
  expect(seen.error).toBeNull();
  expect(seen.data).toEqual([{ scheduled: due.length, completed: due.filter((d) => d.log_id).length }]);
  expect((await alex.rpc("athlete_adherence", { p_gym: gym, p_user: ALEX })).data).toEqual([{ scheduled: 0, completed: 0 }]);

  // Someone who has left the gym has nothing due, as in their app.
  const db = service();
  await db.from("gym_members").update({ status: "inactive" }).eq("gym_id", gym).eq("user_id", ALEX);
  const left = await coach.rpc("athlete_adherence", { p_gym: gym, p_user: ALEX });
  await db.from("gym_members").update({ status: "active" }).eq("gym_id", gym).eq("user_id", ALEX);
  expect(left.data).toEqual([{ scheduled: 0, completed: 0 }]);
});
