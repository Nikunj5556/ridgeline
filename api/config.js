// Only browser-safe settings may leave this endpoint.
function isPublicKey(key) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) return false;
  try {
    // This only filters misconfigured environment values. User auth is checked
    // by Supabase, never by decoding a token in this handler.
    const payload = Buffer.from(key.split(".")[1], "base64url").toString("utf8");
    return JSON.parse(payload).role === "anon";
  } catch {
    return false;
  }
}

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_ANON_KEY?.trim();
  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!admin || !key || key === admin || !isPublicKey(key) ||
      !url || !/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/i.test(url)) {
    return res.status(503).json({ offline: true });
  }
  return res.json({ url, key });
}
