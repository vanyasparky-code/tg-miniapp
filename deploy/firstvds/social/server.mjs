import { createServer } from "node:http";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

const site = "https://redaktop.pro";
const base = "https://supabase-ru.redaktop.pro/social";
const random = () => randomBytes(32).toString("base64url");
const cookie = (value, ttl) =>
  `__Host-redaktop=${value}; Path=/; Max-Age=${ttl}; Secure; HttpOnly; SameSite=Lax`;

export function socialServer(env, request = fetch) {
  const { YANDEX_CLIENT_ID, YANDEX_CLIENT_SECRET, VK_CLIENT_ID, SOCIAL_ID_KEY, SERVICE_ROLE_KEY } = env;
  if (!SERVICE_ROLE_KEY || !SOCIAL_ID_KEY || SOCIAL_ID_KEY.length < 32) throw Error("Missing social secrets");
  const providers = new Map();
  if (YANDEX_CLIENT_ID && YANDEX_CLIENT_SECRET) providers.set("yandex", YANDEX_CLIENT_ID);
  if (VK_CLIENT_ID) providers.set("vk", VK_CLIENT_ID);
  // Single instance: consume browser-bound login attempts and handoffs exactly once.
  const pending = new Map();
  const rates = new Map();
  const cleanup = setInterval(() => {
    for (const [key, item] of pending) if (item.until < Date.now()) pending.delete(key);
    rates.clear();
  }, 60000);
  cleanup.unref();
  async function json(url, options) {
    const r = await request(url, { ...options, redirect: "error", signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw Error("Upstream rejected request");
    return r.json();
  }
  async function exchange(provider, params, attempt) {
    const vk = provider === "vk";
    const code = params.get("code");
    const device = params.get("device_id");
    if (!code || (vk && !device)) throw Error("Incomplete callback");
    const body = new URLSearchParams({
      grant_type: "authorization_code", client_id: providers.get(provider),
      code, code_verifier: attempt.verifier, redirect_uri: attempt.redirect,
      ...(vk ? { device_id: device, state: attempt.state } : { client_secret: YANDEX_CLIENT_SECRET }),
    });
    const token = await json(vk ? "https://id.vk.com/oauth2/auth" : "https://oauth.yandex.ru/token",
      { method: "POST", body });
    if (!token.access_token || token.error || (token.state && token.state !== attempt.state)) throw Error("Invalid exchange");
    let subject;
    let name = vk ? "VK ID" : "Яндекс ID";
    if (vk) {
      subject = token.user_id;
    } else {
      const profile = await json("https://login.yandex.ru/info?format=json",
        { headers: { Authorization: "OAuth " + token.access_token } });
      if (profile.client_id !== YANDEX_CLIENT_ID) throw Error("Wrong audience");
      subject = profile.id;
      name = [profile.real_name, [profile.first_name, profile.last_name].filter(Boolean).join(" "),
        profile.display_name, profile.login].find(value => typeof value === "string" && value.trim())?.trim().slice(0, 120) || name;
    }
    if (!/^[1-9]\d{0,24}$/.test(String(subject))) throw Error("Missing subject");
    // Never use a provider-supplied email to take over an existing email account.
    const id = createHmac("sha256", SOCIAL_ID_KEY).update(provider + ":" + subject).digest("hex").slice(0, 48);
    const email = provider + "-" + id + "@social.invalid";
    const result = await json("http://redaktop-api-gw:8000/auth/v1/admin/generate_link", {
      method: "POST",
      headers: { apikey: SERVICE_ROLE_KEY, Authorization: "Bearer " + SERVICE_ROLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "magiclink", email, data: { full_name: name } }),
    });
    if (result.email !== email || !result.hashed_token) throw Error("Invalid handoff");
    // Existing users can retain the original placeholder on magic-link login.
    if (!vk && result.id && name !== "Яндекс ID" && result.user_metadata?.full_name !== name) {
      await json("http://redaktop-api-gw:8000/auth/v1/admin/users/" + encodeURIComponent(result.id), {
        method: "PUT",
        headers: { apikey: SERVICE_ROLE_KEY, Authorization: "Bearer " + SERVICE_ROLE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ user_metadata: { full_name: name } }),
      });
    }
    return result.hashed_token;
  }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, base);
    const path = url.pathname;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Access-Control-Allow-Origin", site);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    const reply = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    const redirect = location => { res.writeHead(303, { Location: location }); res.end(); };
    const sid = req.headers.cookie?.match(/(?:^|; *)__Host-redaktop=([\w-]{43})(?:;|$)/)?.[1];
    const attempt = pending.get(sid);
    if (path === "/social/providers" && req.method === "GET") return reply(200, [...providers.keys()]);
    if (path === "/social/finish" && req.method === "POST") {
      if (req.headers.origin !== site || !attempt?.hash || attempt.until < Date.now()) return reply(403, {});
      pending.delete(sid);
      res.setHeader("Set-Cookie", cookie("", 0));
      return reply(200, { token_hash: attempt.hash });
    }
    const [, provider, action] = path.match(/^\/social\/(vk|yandex)\/(start|callback)$/) || [];
    if (req.method !== "GET" || !providers.has(provider)) return reply(404, {});
    if (action === "start") {
      const ip = req.headers["x-real-ip"] || req.socket.remoteAddress;
      rates.set(ip, (rates.get(ip) || 0) + 1);
      if (rates.get(ip) > 30 || pending.size >= 5000) return redirect(site + "/?social=error");
      const key = random(), state = random(), verifier = random();
      const callback = base + "/" + provider + "/callback";
      const target = new URL(provider === "vk" ? "https://id.vk.com/authorize" : "https://oauth.yandex.ru/authorize");
      target.search = new URLSearchParams({
        response_type: "code", client_id: providers.get(provider), redirect_uri: callback, state,
        code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        ...(provider === "yandex" ? { scope: "login:info" } : {}),
      });
      pending.set(key, { provider, state, verifier, redirect: callback, until: Date.now() + 600000 });
      res.setHeader("Set-Cookie", cookie(key, 600));
      return redirect(target.href);
    }
    if (attempt?.provider !== provider || attempt.until < Date.now() || url.searchParams.get("state") !== attempt.state)
      return redirect(site + "/?social=error");
    pending.delete(sid);
    try {
      const hash = await exchange(provider, url.searchParams, attempt);
      const key = random();
      pending.set(key, { hash, until: Date.now() + 60000 });
      res.setHeader("Set-Cookie", cookie(key, 60));
      return redirect(site + "/?social=finish");
    } catch {
      res.setHeader("Set-Cookie", cookie("", 0));
      return redirect(site + "/?social=error");
    }
  });
  server.on("close", () => clearInterval(cleanup));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  socialServer(process.env).listen(8787, "0.0.0.0");
