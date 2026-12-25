import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { socialServer } from "../deploy/firstvds/social/server.mjs";

const env = { SOCIAL_ID_KEY: "s".repeat(32), SERVICE_ROLE_KEY: "test",
  VK_CLIENT_ID: "23", YANDEX_CLIENT_ID: "42", YANDEX_CLIENT_SECRET: "secret" };
const origin = "https://redaktop.pro";
async function serve(t, config, upstream) {
  const server = socialServer(config, upstream);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return (path, cookie = "", site = origin, options={}) => fetch(
    "http://127.0.0.1:" + server.address().port + "/social/" + path,
    { method: path === "finish" || path.startsWith("yandex/link/") ? "POST" : "GET", ...options, headers: { cookie, origin: site, ...options.headers }, redirect: "manual" });
}
const cookieOf = response => response.headers.get("set-cookie").split(";")[0];

test("no incomplete provider is advertised", async t => {
  const get = await serve(t, { ...env, VK_CLIENT_ID: "", YANDEX_CLIENT_SECRET: "" });
  assert.deepEqual(await (await get("providers")).json(), []);
  assert.equal((await get("vk/start")).status, 404);
});

for (const provider of ["vk", "yandex"]) {
  test(provider + " requires PKCE, matching browser and state, one-time handoff and stable identity", async t => {
    let challenge;
    const accounts = [];
    const get = await serve(t, env, async (url, opts) => {
      if (url.startsWith("http://redaktop-api-gw:")) {
        if (opts.method === "PUT") {
          assert.equal(JSON.parse(opts.body).user_metadata.full_name, "Иван Краснов");
          return Response.json({});
        }
        const { email, data } = JSON.parse(opts.body);
        if (provider === "yandex") assert.equal(data.full_name, "Иван Краснов");
        accounts.push(email);
        return Response.json({ id: "77", email, hashed_token: "one-time" });
      }
      if (url.startsWith("https://login.yandex.ru/")) return Response.json({ id: "77", client_id: "42", real_name: "Иван Краснов" });
      const params = opts.body;
      assert.equal(createHash("sha256").update(params.get("code_verifier")).digest("base64url"), challenge);
      if (provider === "vk") assert.equal(params.get("device_id"), "device");
      else assert.equal(params.get("client_secret"), "secret");
      return Response.json({ access_token: "test", user_id: 77, email: "someone@example.com" });
    });
    for (let i = 0; i < 2; i++) {
      const start = await get(provider + "/start");
      const params = new URL(start.headers.get("location")).searchParams;
      assert.equal(params.get("redirect_uri"), "https://supabase-ru.redaktop.pro/social/" + provider + "/callback");
      assert.equal(params.get("client_id"), provider === "vk" ? env.VK_CLIENT_ID : env.YANDEX_CLIENT_ID);
      challenge = params.get("code_challenge");
      const cookie = cookieOf(start);
      const callback = provider + "/callback?code=ok&device_id=device&state=" + params.get("state");
      for (const bad of [await get(callback), await get(callback + "x", cookie)]) {
        assert.equal(bad.headers.get("location"), origin + "/?social=error");
      }
      const success = await get(callback, cookie);
      assert.equal(success.headers.get("location"), origin + "/?social=finish");
      assert.equal((await get(callback, cookie)).headers.get("location"), origin + "/?social=error");
      const key = cookieOf(success);
      assert.equal((await get("finish", key, "https://example.com")).status, 403);
      assert.deepEqual(await (await get("finish", key)).json(), { token_hash: "one-time" });
      assert.equal((await get("finish", key)).status, 403);
    }
    assert.equal(accounts.length, 2);
    assert.equal(accounts[0], accounts[1]);
    assert.ok(accounts[0].startsWith(provider + "-") && accounts[0].endsWith("@social.invalid"));
  });
}


const targetId="10000000-0000-4000-8000-000000000001",sourceId="20000000-0000-4000-8000-000000000001";
const targetEmail="alpha.test@yandex.ru", goodUser={id:targetId,email:targetEmail,email_confirmed_at:"2026-01-01T00:00:00Z",identities:[{provider:"email"}]};
function linkUpstream({login="alpha-test",conflict=false}={}){
  const state={mapping:null,commits:0,preflights:0,links:[],candidateCalls:0,user:goodUser};
  const upstream=async(url,opts)=>{
    const parsed=new URL(url),p=parsed.pathname;
    if(p==="/token"&&parsed.hostname==="oauth.yandex.ru")return Response.json({access_token:"yandex-test"});
    if(parsed.hostname==="login.yandex.ru")return Response.json({id:"77",client_id:"42",login,default_email:"untrusted@example.invalid",real_name:"Tester"});
    if(parsed.hostname==="id.vk.com")return Response.json({access_token:"vk-test",user_id:77,email:targetEmail});
    if(p==="/rest/v1/rpc/redaktop_yandex_lookup")return Response.json(state.mapping?{target_auth_user_id:targetId}:{});
    if(p==="/rest/v1/rpc/redaktop_yandex_candidates"){state.candidateCalls++;return Response.json(true);}
    if(p==="/rest/v1/rpc/redaktop_yandex_preflight"){
      state.preflights++;const b=JSON.parse(opts.body);assert.equal(b.p_email,targetEmail);assert.equal(b.p_native_login,"alpha-test");
      return Response.json(conflict?{status:"conflict"}:{status:"ready",target_auth_user_id:targetId});
    }
    if(p==="/auth/v1/user")return Response.json(opts.headers.Authorization==="Bearer correct-session"?goodUser:{...goodUser,id:sourceId,email:"other@yandex.ru"});
    if(p==="/rest/v1/rpc/redaktop_yandex_link_commit"){
      state.commits++;const b=JSON.parse(opts.body);assert.equal(b.p_target_auth_user_id,targetId);assert.equal(b.p_source_auth_user_id,sourceId);assert.equal(b.p_expected_email,targetEmail);
      if(conflict)return Response.json({status:"conflict"});state.mapping=true;return Response.json({status:"linked"});
    }
    if(p==="/auth/v1/admin/users/"+targetId&&opts.method!=="PUT")return Response.json(state.user);
    if(p.startsWith("/auth/v1/admin/users/")&&opts.method==="PUT")return Response.json({});
    if(p==="/auth/v1/admin/generate_link"){
      const b=JSON.parse(opts.body);state.links.push(b.email);
      if(b.email===targetEmail){assert.equal(b.data,undefined,"canonical metadata untouched");return Response.json({id:targetId,email:targetEmail,hashed_token:"canonical-token"});}
      assert.match(b.email,/^(yandex|vk)-[0-9a-f]{48}@social\.invalid$/);return Response.json({id:sourceId,email:b.email,hashed_token:"synthetic-token",user_metadata:{full_name:"Tester"}});
    }
    throw Error("Unexpected mocked request: "+url);
  };return {state,upstream};
}
const linkEnv={...env,YANDEX_ACCOUNT_LINKING_ENABLED:"true",YANDEX_ACCOUNT_LINKING_NEW_LINKS_ENABLED:"true"};
async function yandexAttempt(get){const start=await get("yandex/start"),params=new URL(start.headers.get("location")).searchParams;return get("yandex/callback?code=ok&state="+params.get("state"),cookieOf(start));}
const jsonPost=(body,token)=>({headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(body)});

test("Yandex first login requires both OAuth and exact confirmed email session, no canonical handoff before proof",async t=>{
  const {state,upstream}=linkUpstream();const get=await serve(t,linkEnv,upstream);const response=await yandexAttempt(get);
  assert.equal(response.headers.get("location"),origin+"/?social=link");const cookie=cookieOf(response);
  assert.equal(state.links.length,0);assert.equal((await get("finish",cookie)).status,403);
  assert.equal((await get("yandex/link/prepare",cookie,"https://evil.example",jsonPost({email:targetEmail}))).status,403);
  assert.equal((await get("yandex/link/prepare",cookie,origin,jsonPost({email:"untrusted@example.invalid"}))).status,400);
  assert.equal(state.preflights,0);
  const prep=await get("yandex/link/prepare",cookie,origin,jsonPost({email:targetEmail}));assert.equal(prep.status,200);assert.deepEqual(await prep.json(),{email:targetEmail});
  assert.equal((await get("yandex/link/prepare",cookie,origin,jsonPost({email:targetEmail}))).status,429);
  assert.equal((await get("yandex/link/complete",cookie,origin,jsonPost({}))).status,401);
  assert.equal((await get("yandex/link/complete",cookie,origin,jsonPost({},"wrong-session"))).status,403);assert.equal(state.commits,0);assert.equal(state.links.length,0);
  const completed=await get("yandex/link/complete",cookie,origin,jsonPost({},"correct-session"));assert.equal(completed.status,200);assert.deepEqual(await completed.json(),{linked:true});assert.equal(state.commits,1);assert.match(state.links[0],/^yandex-/);
  assert.equal((await get("yandex/link/complete",cookie,origin,jsonPost({},"correct-session"))).status,403);assert.equal(state.commits,1);
  const linked=await yandexAttempt(get);assert.equal(linked.headers.get("location"),origin+"/?social=finish");const finish=await get("finish",cookieOf(linked));assert.deepEqual(await finish.json(),{token_hash:"canonical-token"});assert.equal(state.links.at(-1),targetEmail);
  state.user={...goodUser,email_confirmed_at:null};const revoked=await yandexAttempt(get);assert.equal(revoked.headers.get("location"),origin+"/?social=error");
});
test("existing conflicting Yandex source data is not linked; user may explicitly continue separately",async t=>{
  const {state,upstream}=linkUpstream({conflict:true});const get=await serve(t,linkEnv,upstream);const response=await yandexAttempt(get);const cookie=cookieOf(response);
  const prep=await get("yandex/link/prepare",cookie,origin,jsonPost({email:targetEmail}));assert.equal(prep.status,409);assert.deepEqual(await prep.json(),{code:"LINK_CONFLICT"});assert.equal(state.commits,0);assert.equal(state.links.length,0);
  const skip=await get("yandex/link/skip",cookie,origin,jsonPost({}));assert.equal(skip.status,200);assert.deepEqual(await skip.json(),{token_hash:"synthetic-token"});assert.equal((await get("yandex/link/skip",cookie,origin,jsonPost({}))).status,403);
});
test("external Yandex login/default email and VK remain isolated; no auto-link even with provider email",async t=>{
  const {state,upstream}=linkUpstream({login:"external@example.invalid"});const get=await serve(t,linkEnv,upstream);
  const y=await yandexAttempt(get);assert.equal(y.headers.get("location"),origin+"/?social=finish");assert.equal(state.candidateCalls,0);assert.match(state.links[0],/^yandex-/);
  const start=await get("vk/start"),params=new URL(start.headers.get("location")).searchParams;const vk=await get("vk/callback?code=ok&device_id=device&state="+params.get("state"),cookieOf(start));assert.equal(vk.headers.get("location"),origin+"/?social=finish");assert.match(state.links[1],/^vk-/);assert.equal(state.commits,0);
});

test('rollback disables new linking only and preserves existing canonical Yandex mappings',async t=>{
  const {state,upstream}=linkUpstream();const get=await serve(t,{...linkEnv,YANDEX_ACCOUNT_LINKING_NEW_LINKS_ENABLED:'false'},upstream);
  const unlinked=await yandexAttempt(get);assert.equal(unlinked.headers.get('location'),origin+'/?social=finish');assert.equal(state.candidateCalls,0);assert.match(state.links[0],/^yandex-/);
  state.mapping=true;const linked=await yandexAttempt(get);assert.equal(linked.headers.get('location'),origin+'/?social=finish');
  assert.deepEqual(await (await get('finish',cookieOf(linked))).json(),{token_hash:'canonical-token'});assert.equal(state.links.at(-1),targetEmail);
});
