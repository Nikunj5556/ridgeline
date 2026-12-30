import assert from "node:assert/strict";
import config from "../api/config.js";
import profile from "../api/profile.js";
Object.assign(process.env, {
  SUPABASE_URL: "https://example.test",
  SUPABASE_ANON_KEY: "sb_publishable_test",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-test",
});
const res = {
  setHeader() {},
  json(v) {
    this.data = v;
  },
  status(n) {
    this.code = n;
    return this;
  },
  end() {},
};
config({method:"GET"}, res);
assert.deepEqual(res.data,{url:"https://example.test",key:"sb_publishable_test"});
const anon = process.env.SUPABASE_ANON_KEY;
const jwt = (role) => "header." + Buffer.from(JSON.stringify({role})).toString("base64url") + ".sig";
for (const bad of ["server-only-test", "sb_secret_invalid", jwt("service_role"), "unrecognized"]) {
  process.env.SUPABASE_ANON_KEY = bad;
  config({method:"GET"}, res);
  assert.equal(res.code,503);
  assert.deepEqual(res.data,{offline:true});
}
process.env.SUPABASE_ANON_KEY = jwt("anon");
config({method:"GET"}, res);
assert.equal(res.data.key, jwt("anon"));
process.env.SUPABASE_ANON_KEY=anon;
assert.equal(JSON.stringify(res.data).includes("server-only-test"), false);
await profile({ headers: {}, method: "GET" }, res);
assert.equal(res.code, 401);
let seen = [];
global.fetch = async (url, opts) => {
  seen.push([url, opts]);
  return Response.json(
    url.endsWith("/user")
      ? {
          id: "server-user",
          email: "a@example.test",
          email_confirmed_at: "verified",
        }
      : [],
  );
};
await profile(
  {
    method: "PUT",
    headers: { authorization: "Bearer fake" },
    body: { revision: 4, rider: "wrong", data: { cash: 101 } },
  },
  res,
);
assert(seen[1][0].includes("rider=eq.server-user&revision=eq.4"));
assert.equal(JSON.parse(seen[1][1].body).rider, "server-user");
assert.equal(res.code, 409);
console.log("API tests passed");
