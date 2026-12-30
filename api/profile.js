// Only this trusted function can write the single-player cloud profile. Online balances live separately.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_ANON_KEY?.trim();
  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/i.test(url) ||
      !key || !admin || key === admin) return res.status(503).end();
  if (!["GET", "PUT"].includes(req.method)) return res.status(405).end();
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) return res.status(401).end();
  try {
    const auth = await fetch(url + "/auth/v1/user", {
      headers: { apikey: key, authorization },
      redirect: "error",
    });
    if (!auth.ok) return res.status(401).end();
    const user = await auth.json();
    if (!user.email_confirmed_at || !user.email || !user.id)
      return res.status(403).end();
    const rider = user.id,
      path = url + "/rest/v1/rl_profiles",
      where = "?rider=eq." + encodeURIComponent(rider);
    const headers = {
      apikey: admin,
      Authorization: "Bearer " + admin,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    };
    let result;
    if (req.method === "GET") {
      result = await fetch(path + where + "&select=revision,data", { headers, redirect: "error" });
      if (!result.ok) return res.status(503).end();
      return res.json((await result.json())[0] || { revision: 0 });
    }
    const { revision, data } = req.body || {};
    if (
      !Number.isSafeInteger(revision) ||
      revision < 0 ||
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      JSON.stringify(data).length > 700000
    )
      return res.status(400).end();
    result = await fetch(
      revision ? path + where + "&revision=eq." + revision : path,
      {
        redirect: "error",
        method: revision ? "PATCH" : "POST",
        headers,
        body: JSON.stringify({
          rider,
          data,
          revision: revision + 1,
          updated: new Date().toISOString(),
        }),
      },
    );
    if (result.status === 409) return res.status(409).end();
    if (!result.ok) return res.status(503).end();
    if (!(await result.json()).length) return res.status(409).end();
    res.json({ revision: revision + 1 });
  } catch {
    res.status(503).end();
  }
}
