const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.join(__dirname, "..");

test("Tektonik uses the standard server rates for 14 seconds", () => {
  const {context}=workerFixture();
  const t={slug:"tektonik",duration:14,generation_mode:"genjutsu_motion_template"};
  assert.deepEqual(["480p","720p","1080p"].map(r=>context.getTemplateTokenPrice(t,r)),[233,346,642]);
});

test("Telegram upload references belong to the authenticated user", () => {
  const {context}=workerFixture();
  const path=context.getPublicMediaPrefix()+"uploads/42/00000000-0000-4000-8000-000000000001.jpg";
  assert.equal(context.normalizeUploadedMediaUrl(path,"photo",42),path);
  assert.throws(()=>context.normalizeUploadedMediaUrl(path,"photo",43));
  assert.throws(()=>context.normalizeUploadedMediaUrl(path+"/other","photo",42));
});

function workerFixture(authUser = { id: "auth-a", user_metadata: {} }, env = {}) {
  const rows = new Map();
  const queries = [];
  const database = {
    auth: { getUser: async () => ({ data: { user: authUser }, error: null }) },
    from(table) {
      if (table === "app_users") return {
        upsert(values, options) {
          const key = `${options.onConflict}:${values[options.onConflict]}`;
          const row = { id: `profile-${rows.size + 1}`, balance_tokens: 0, ...rows.get(key), ...values };
          rows.set(key, row);
          return { select: () => ({ single: async () => ({ data: row, error: null }) }) };
        },
      };
      const filters = [];
      const query = {
        select() { return query; },
        eq(column, value) { filters.push([column, value]); return query; },
        order() { return query; },
        limit() { queries.push({ table, filters }); return Promise.resolve({ data: [], error: null }); },
      };
      return query;
    },
  };
  const context = vm.createContext({
    require(name) { return name === "@supabase/supabase-js" ? { createClient: () => database } : require(name === "./guards.cjs" ? "../guards.cjs" : name); },
    process: { env: { BOT_TOKEN: "unit-test-only", SUPABASE_URL: "https://example.invalid", ...env } },
    Buffer, URL, console, setTimeout, clearTimeout, setInterval,
  });
  const source = fs.readFileSync(path.join(root, "worker.js"), "utf8");
  assert.match(source, /\nstartWorker\(\);\s*$/);
  vm.runInContext(source.replace(/\nstartWorker\(\);\s*$/, ""), context);
  return { context, rows, queries, database };
}

test("catalog preview skips background jobs and rejects writes and payment callbacks", async () => {
  const { context } = workerFixture(undefined, { REDAKTOP_CATALOG_PREVIEW: "true" });
  let started = 0;
  context.startHttpServer = () => { started++; };
  await context.startWorker();
  assert.equal(started, 1);
  for (const [method, url, expected] of [
    ["GET", "/health", 200], ["POST", "/api/orders", 403],
    ["GET", "/robokassa-result", 403], ["POST", "/api/catalog", 403],
  ]) {
    const res = { setHeader() {}, end() {} };
    await context.handleHttpRequest({ method, url, headers: {} }, res);
    assert.equal(res.statusCode, expected);
  }
});

test("account QA permits the profile route but never starts background processing", async () => {
  const { context } = workerFixture(undefined, { REDAKTOP_ACCOUNT_QA: "true" });
  let started = 0;
  context.startHttpServer = () => { started++; };
  await context.startWorker();
  assert.equal(started, 1);
  for (const url of ["/api/token-checkout", "/api/orders", "/api/custom-generations", "/robokassa-result"]) {
    const res = { setHeader() {}, end() {} };
    await context.handleHttpRequest({ method: "POST", url, headers: {} }, res);
    assert.equal(res.statusCode, 403);
  }
});

test("Supabase identity is verified by Auth, not taken from the request body", async () => {
  const { context } = workerFixture({ id: "verified-user", user_metadata: { full_name: "Test User" } });
  const identity = await context.resolvePlatformIdentity(
    { headers: { authorization: "Bearer header.payload.signature" } },
    { authUserId: "forged-user", id: "forged-profile" },
  );
  assert.equal(identity.authUserId, "verified-user");
  assert.equal(identity.first_name, "Test User");
});

test("Telegram upload authorizes only a server-generated path for the verified user", async () => {
  const { context, database } = workerFixture();
  const signed = [];
  database.storage = {
    from(bucket) {
      assert.equal(bucket, "media");
      return {
        async createSignedUploadUrl(path) {
          signed.push(path);
          return { data: { token: "test-signature" }, error: null };
        },
      };
    },
  };
  await assert.rejects(context.createTelegramUpload({ authUserId: "web-a" }, "image/png", 100), { statusCode: 403 });
  await assert.rejects(context.createTelegramUpload({ id: "1/other" }, "image/png", 100), { statusCode: 403 });
  await assert.rejects(context.createTelegramUpload({ id: 123 }, "text/html", 100), { statusCode: 400 });
  await assert.rejects(context.createTelegramUpload({ id: 123 }, "image/png", 201 * 1024 * 1024), { statusCode: 400 });
  const ticket = await context.createTelegramUpload({ id: 123 }, "image/png", 100);
  assert.match(ticket.path, /^uploads\/123\/[0-9a-f-]{36}\.png$/);
  assert.equal(ticket.token, "test-signature");
  assert.deepEqual(signed, [ticket.path]);
});

test("production domains can access the API without allowing unrelated origins", () => {
  const { context } = workerFixture();
  for (const origin of ["https://redaktop.pro", "https://www.redaktop.pro", "https://tg-miniapp-liart.vercel.app"]) {
    assert.equal(context.isAllowedFrontendOrigin(origin), true);
    const headers = {};
    context.applyCorsHeaders({ headers: { origin } }, { setHeader: (name, value) => { headers[name] = value; } });
    assert.equal(headers["Access-Control-Allow-Origin"], origin);
  }
  assert.equal(context.isAllowedFrontendOrigin("https://redaktop.pro.example.com"), false);
  context.process.env.FRONTEND_ORIGINS = "https://configured.example";
  assert.equal(context.isAllowedFrontendOrigin("https://configured.example"), true);
  assert.equal(context.isAllowedFrontendOrigin("https://redaktop.pro"), false);
});

test("invalid Supabase sessions cannot access a profile", async () => {
  const { context, database } = workerFixture();
  database.auth.getUser = async () => ({ data: { user: null }, error: new Error("Invalid token") });
  await assert.rejects(
    context.resolvePlatformIdentity({ headers: { authorization: "Bearer invalid.test.jwt" } }),
    error => error.statusCode === 401 && error.apiCode === "AUTH_REQUIRED",
  );
});

test("repeated profile loads preserve the ID and balance", async () => {
  const { context, rows } = workerFixture();
  const identity = { authUserId: "auth-a", first_name: "Test User" };
  const first = await context.getPlatformAccount(identity);
  rows.get("auth_user_id:auth-a").balance_tokens = 37;
  const second = await context.getPlatformAccount(identity);
  assert.equal(first.user.id, second.user.id);
  assert.equal(second.balance_tokens, 37);
  assert.equal(rows.size, 1);
});

test("different users and Telegram accounts have separate profiles", async () => {
  const { context } = workerFixture();
  const first = await context.getPlatformAccount({ authUserId: "auth-a" });
  const second = await context.getPlatformAccount({ authUserId: "auth-b" });
  const telegram = await context.getPlatformAccount({ id: "auth-a" });
  assert.notEqual(first.user.id, second.user.id);
  assert.notEqual(first.user.id, telegram.user.id);
});

test("web history is scoped to the saved platform profile", async () => {
  const { context, queries } = workerFixture();
  const identity = { authUserId: "auth-a" };
  const account = await context.getPlatformAccount(identity);
  await context.getPlatformHistory(identity);
  assert.deepEqual(queries, [
    { table: "orders", filters: [["app_user_id", account.user.id]] },
    { table: "custom_generations", filters: [["user_id", account.user.id]] },
  ]);
});

test("existing Telegram browser sessions still work", async () => {
  const { context } = workerFixture();
  const token = context.createWebSessionToken({ id: 12345, first_name: "Test" });
  const identity = await context.resolvePlatformIdentity({ headers: { authorization: `Bearer ${token}` } });
  assert.equal(identity.id, "12345");
});

test("website auth restores a saved session and clears it on sign-out", async () => {
  const session = { user: { id: "auth-a", email: "test@example.invalid" } };
  const observed = [];
  let signedOut = false;
  const context = vm.createContext({
    window: {},
    document: { getElementById: () => null },
    location: { href: "https://example.invalid/", pathname: "/", origin: "https://example.invalid" },
    URL, URLSearchParams, setTimeout,
  });
  vm.runInContext(fs.readFileSync(path.join(root, "web-auth.js"), "utf8"), context);
  const auth = context.window.createWebsiteAuth({
    auth: {
      onAuthStateChange() {},
      getSession: async () => ({ data: { session } }),
      signOut: async () => ({ error: null }),
    },
    onSession: value => observed.push(value),
    platformSignOut: () => { signedOut = true; },
    loadProviders: async () => ({ external: { google: false } }),
  });
  await auth.init();
  assert.equal(observed[0], session);
  await auth.signOut();
  assert.equal(observed[1], null);
  assert.equal(signedOut, true);
});
