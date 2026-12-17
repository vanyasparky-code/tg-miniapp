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
  return (path, cookie = "", site = origin) => fetch(
    "http://127.0.0.1:" + server.address().port + "/social/" + path,
    { method: path === "finish" ? "POST" : "GET", headers: { cookie, origin: site }, redirect: "manual" });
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
