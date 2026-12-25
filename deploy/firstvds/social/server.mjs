import { createServer } from "node:http";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

const site = "https://redaktop.pro";
const base = "https://supabase-ru.redaktop.pro/social";
const random = () => randomBytes(32).toString("base64url");
const api = "http://redaktop-api-gw:8000";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Native Yandex login is independent of unverified/default_email or display-name data.
// Yandex documents dot/hyphen equivalence. Restrict the first version to @yandex.ru only.
export function nativeYandexLogin(value) {
  const login = typeof value === "string" ? value.toLowerCase() : "";
  return login.length <= 64 && /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(login) ? login.replaceAll(".","-") : null;
}
export function nativeYandexMailbox(value) {
  const parts = typeof value === "string" ? value.trim().toLowerCase().split("@") : [];
  return parts.length === 2 && parts[1] === "yandex.ru" ? nativeYandexLogin(parts[0]) : null;
}
function verifiedTarget(user, targetId, login, expectedEmail = null) {
  return user?.id === targetId && uuid.test(targetId) && !!user.email_confirmed_at &&
    user.identities?.some(identity=>identity.provider === "email") && nativeYandexMailbox(user.email) === login &&
    (expectedEmail === null || user.email.toLowerCase() === expectedEmail.toLowerCase());
}
async function readJson(req) {
  if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) throw Error("Invalid request");
  const chunks=[];let size=0;
  for await (const chunk of req) { size+=chunk.length;if(size>2048)throw Error("Invalid request");chunks.push(chunk); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
const cookie = (value, ttl) =>
  `__Host-redaktop=${value}; Path=/; Max-Age=${ttl}; Secure; HttpOnly; SameSite=Lax`;

export function socialServer(env, request = fetch) {
  const { YANDEX_CLIENT_ID, YANDEX_CLIENT_SECRET, VK_CLIENT_ID, SOCIAL_ID_KEY, SERVICE_ROLE_KEY } = env;
  if (!SERVICE_ROLE_KEY || !SOCIAL_ID_KEY || SOCIAL_ID_KEY.length < 32) throw Error("Missing social secrets");
  const linkingEnabled = env.YANDEX_ACCOUNT_LINKING_ENABLED === "true";
  const newLinksEnabled = linkingEnabled && env.YANDEX_ACCOUNT_LINKING_NEW_LINKS_ENABLED === "true";
  const serviceHeaders = { apikey: SERVICE_ROLE_KEY, Authorization: "Bearer " + SERVICE_ROLE_KEY, "Content-Type": "application/json" };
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
  async function rpc(name, body) {
    return json(api + "/rest/v1/rpc/" + name, {method:"POST",headers:serviceHeaders,body:JSON.stringify(body)});
  }
  async function getAuthUser(id) {
    if (!uuid.test(id)) throw Error("Invalid account");
    return json(api + "/auth/v1/admin/users/" + encodeURIComponent(id), {headers:serviceHeaders});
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
    let subject, login = null;
    let name = vk ? "VK ID" : "Яндекс ID";
    if (vk) {
      subject = token.user_id;
    } else {
      const profile = await json("https://login.yandex.ru/info?format=json",
        { headers: { Authorization: "OAuth " + token.access_token } });
      if (profile.client_id !== YANDEX_CLIENT_ID) throw Error("Wrong audience");
      subject = profile.id;
      login = nativeYandexLogin(profile.login);
      name = [profile.real_name, [profile.first_name, profile.last_name].filter(Boolean).join(" "),
        profile.display_name, profile.login].find(value => typeof value === "string" && value.trim())?.trim().slice(0, 120) || name;
    }
    if (!/^[1-9]\d{0,24}$/.test(String(subject))) throw Error("Missing subject");
    // Never use a provider-supplied default_email to take over an existing account.
    const subjectHash = createHmac("sha256", SOCIAL_ID_KEY).update(provider + ":" + subject).digest("hex").slice(0, 48);
    return {provider,subjectHash,login,name,email:provider + "-" + subjectHash + "@social.invalid"};
  }
  async function issueSynthetic(identity) {
    const {email,name,provider}=identity;
    const result = await json(api+"/auth/v1/admin/generate_link", {method:"POST",headers:serviceHeaders,
      body:JSON.stringify({type:"magiclink",email,data:{full_name:name}})});
    if (result.email !== email || !result.hashed_token) throw Error("Invalid handoff");
    if (provider === "yandex" && result.id && name !== "Яндекс ID" && result.user_metadata?.full_name !== name) {
      await json(api+"/auth/v1/admin/users/"+encodeURIComponent(result.id), {method:"PUT",headers:serviceHeaders,body:JSON.stringify({user_metadata:{full_name:name}})});
    }
    return result;
  }
  async function linkedHandoff(identity) {
    if (!linkingEnabled || identity.provider !== "yandex") return null;
    const mapping = await rpc("redaktop_yandex_lookup",{p_subject_hash:identity.subjectHash});
    if (!mapping?.target_auth_user_id) return null;
    const target = await getAuthUser(mapping.target_auth_user_id);
    if (!identity.login || !verifiedTarget(target,mapping.target_auth_user_id,identity.login)) throw Error("Linked account no longer eligible");
    // Never modify existing password, name, or email. Validate the returned auth UUID before handoff.
    const result=await json(api+"/auth/v1/admin/generate_link",{method:"POST",headers:serviceHeaders,body:JSON.stringify({type:"magiclink",email:target.email})});
    if (result.id!==target.id||result.email!==target.email||!result.hashed_token) throw Error("Invalid linked handoff");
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
    if (path.startsWith("/social/yandex/link/")) {
      if(!newLinksEnabled||req.headers.origin!==site)return reply(403,{});
      if(req.method==="OPTIONS"){
        res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");res.setHeader("Access-Control-Allow-Headers","Content-Type, Authorization");
        res.writeHead(204);return res.end();
      }
      if(req.method!=="POST"||!attempt?.link||attempt.until<Date.now()||attempt.finishing)return reply(403,{});
      const identity=attempt.link;
      if(path==="/social/yandex/link/prepare"){
        // Request requires explicit button action and is scoped to the provider's native mailbox.
        try{
          const {email:raw}=await readJson(req);const email=typeof raw==="string"?raw.trim().toLowerCase():"";
          if(nativeYandexMailbox(email)!==identity.login)return reply(400,{code:"NOT_ELIGIBLE"});
          if(attempt.lastPrepare&&Date.now()-attempt.lastPrepare<60000)return reply(429,{code:"RATE_LIMIT"});
          attempt.lastPrepare=Date.now();attempt.prepared=null;
          const result=await rpc("redaktop_yandex_preflight",{p_subject_hash:identity.subjectHash,p_native_login:identity.login,p_email:email});
          if(pending.get(sid)!==attempt||attempt.finishing)return reply(403,{});
          if(result?.status==="conflict")return reply(409,{code:"LINK_CONFLICT"});
          if(result?.status!=="ready"||!uuid.test(result.target_auth_user_id))return reply(400,{code:"NOT_ELIGIBLE"});
          attempt.prepared={targetId:result.target_auth_user_id,email,until:Date.now()+300000};
          return reply(200,{email}); // Browser explicitly requests Supabase OTP with shouldCreateUser:false.
        }catch{return reply(400,{code:"LINK_FAILED"});}
      }
      if(path==="/social/yandex/link/complete"){
        if(!attempt.prepared||attempt.prepared.until<Date.now())return reply(403,{code:"PROOF_EXPIRED"});
        const token=String(req.headers.authorization||"").match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
        if(!token||token.length>8192)return reply(401,{code:"PROOF_REQUIRED"});
        attempt.finishing=true;
        try{
          const target=await json(api+"/auth/v1/user",{headers:{apikey:SERVICE_ROLE_KEY,Authorization:"Bearer "+token}});
          const {targetId,email}=attempt.prepared;
          if(!verifiedTarget(target,targetId,identity.login,email))return reply(403,{code:"PROOF_REQUIRED"});
          // Resolve/create the existing synthetic auth identity, never exposing its handoff. Its UUID fences stale sessions.
          const source=await issueSynthetic(identity);
          if(!uuid.test(source.id))throw Error("Invalid source");
          const result=await rpc("redaktop_yandex_link_commit",{p_subject_hash:identity.subjectHash,p_native_login:identity.login,p_target_auth_user_id:targetId,p_source_auth_user_id:source.id,p_expected_email:email});
          if(result?.status==="conflict")return reply(409,{code:"LINK_CONFLICT"});
          if(result?.status!=="linked")return reply(403,{code:"PROOF_REQUIRED"});
          pending.delete(sid);res.setHeader("Set-Cookie",cookie("",0));return reply(200,{linked:true});
        }catch{return reply(500,{code:"LINK_FAILED"});}finally{attempt.finishing=false;}
      }
      if(path==="/social/yandex/link/skip"){
        attempt.finishing=true;
        try{
          const hash=await linkedHandoff(identity)||(await issueSynthetic(identity)).hashed_token;
          pending.delete(sid);res.setHeader("Set-Cookie",cookie("",0));return reply(200,{token_hash:hash});
        }catch{return reply(500,{code:"LINK_FAILED"});}finally{attempt.finishing=false;}
      }
      return reply(404,{});
    }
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
      const identity=await exchange(provider,url.searchParams,attempt);
      const key=random();
      const linked=await linkedHandoff(identity);
      if(!linked&&newLinksEnabled&&provider==="yandex"&&identity.login&&await rpc("redaktop_yandex_candidates",{p_native_login:identity.login})===true){
        // Existing confirmed mailbox may exist; do not generate or return a canonical session until both proofs.
        pending.set(key,{link:identity,until:Date.now()+600000});res.setHeader("Set-Cookie",cookie(key,600));
        return redirect(site+"/?social=link");
      }
      const hash=linked||(await issueSynthetic(identity)).hashed_token;
      pending.set(key,{hash,until:Date.now()+60000});res.setHeader("Set-Cookie",cookie(key,60));
      return redirect(site+"/?social=finish");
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
