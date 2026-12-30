import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite(),
  sql = fs.readFileSync(
    new URL("../db/Ridgeline.sql", import.meta.url),
    "utf8",
  );
const A = "10000000-0000-0000-0000-000000000001",
  B = "20000000-0000-0000-0000-000000000002";
await db.exec(
  `create role authenticated;create role anon;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;insert into auth.users values ('${A}','a@example.test',now()),('${B}','b@example.test',null);`,
);
await db.exec(sql);
await db.exec(sql);
async function play(uid, cmd, args = {}) {
  await db.exec(`set test.uid='${uid}'`);
  return (
    await db.query("select public.rl_play($1,$2) as value", [
      cmd,
      JSON.stringify(args),
    ])
  ).rows[0].value;
}
await assert.rejects(play(B, "account"));
await db.exec("update auth.users set email_confirmed_at=now()");
for (const kind of ["race", "cancel", "relay", "expiry"]) {
  const relay = kind === "relay",
    stake = relay ? 0 : 100;
  let r = await play(A, "create", { track: 0, stake, relay }),
    code = r.room.code;
  await assert.rejects(play(B, "join", { code, stake: 25 }));
  await play(B, "join", { code, stake });
  await assert.rejects(play(B, "start", { code }));
  if (kind === "cancel") {
    assert.equal((await play(B, "leave", { code })).room.state, "cancelled");
    continue;
  }
  await play(A, "start", { code });
  if (kind === "expiry") {
    await db.exec("update rl_rooms set expires=now()-interval '1 minute'");
    assert.equal((await play(A, "read", { code })).room.state, "cancelled");
    continue;
  }
  await db.exec(
    "update rl_rooms set starts=now()-interval '6 seconds' where state='running'; update rl_riders set tick=now()-interval '1 second' where active",
  );
  r = await play(A, "drive", {
    code,
    z: 9000,
    v: 300,
    pedal: true,
    turbo: true,
  });
  assert(r.players[0].z > 0 && r.players[0].z < 30);
  for (let i = 0; i < (relay ? 2 : 1); i++) {
    await db.exec(
      "update rl_riders set z=" +
        (relay && i === 0 ? 3999 : 7999) +
        ",v=22,tick=now()-interval '1 second' where active",
    );
    r = await play(i ? B : A, "drive", { code, pedal: true });
    if (relay && i === 0) assert.equal(r.room.leg, 2);
  }
  assert.equal(r.room.state, "finished");
  await play(A, "drive", { code });
}
assert.equal((await play(A, "account")).account.credits, 1100);
assert.equal((await play(B, "account")).account.credits, 900);
await db.exec("set role authenticated");
await assert.rejects(db.exec("update rl_accounts set credits=5000"));
console.log("Database tests passed");
await db.close();
