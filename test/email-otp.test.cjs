const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createClient } = require('@supabase/supabase-js');
const root = path.join(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'web-auth.js'), 'utf8');
const sampleEmail = 'new-user@example.invalid';
const samplePassword = 'Unit-test-password';
const session = { user: { id: 'auth-user-id', email: sampleEmail }, access_token: 'mock-access-token', refresh_token: 'mock-refresh-token', expires_in: 3600, token_type: 'bearer' };
const ok = data => ({ error: null, data });

// Exercise the exact website form/event handlers with a minimal DOM adapter.
// This does not send an actual email or call a production service.
function fixture(auth, { initialUrl = 'https://redaktop.pro/?template=gift_under_tree', socialBase, providerFetch, online = true } = {}) {
  let form, message, expiry, title, body, open = false, closeCount = 0;
  let now = 100000;
  let timerId = 0;
  const timers = new Map(), sessions = [];
  const loc = new URL(initialUrl);
  const assigned = []; loc.assign = url => assigned.push(url);
  function clockAdvance(ms) {
    now += ms;
    for (const [id, timer] of [...timers]) if (timer.until <= now) { timers.delete(id); timer.fn(); }
  }
  const ctx = vm.createContext({
    window: {}, location: loc, URL, URLSearchParams, AbortController, Date: { now: () => now },
    navigator: { onLine: online }, fetch: providerFetch || (() => Promise.reject(new Error('Discovery unavailable'))),
    setTimeout(fn, delay = 0) { const id = ++timerId; timers.set(id, { fn, until: now + delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    history: { replaceState() {} },
    document: { getElementById(id) { return id === 'websiteAuthForm' ? form : id === 'websiteAuthMessage' ? message : id === 'websiteCodeExpiry' ? expiry : form?.byId.get(id) || null; } },
  });
  vm.runInContext(code, ctx);
  const website = ctx.window.createWebsiteAuth({
    auth, socialBase,
    openModal(modal) {
      title = modal.title; body = modal.body; open = true;
      if (form) form.isConnected = false;
      message = { textContent: '', hidden: false, error: false, classList: { toggle(_class, state) { message.error = state; } } };
      expiry = body.includes('id="websiteCodeExpiry"') ? {textContent:''} : null;
      const inputs = new Map(), buttons = [], byId = new Map();
      for (const match of body.matchAll(/<input\b([^>]*)>/g)) {
        const name = match[1].match(/\bname="([^"]+)"/)?.[1];
        if (name) inputs.set(name, { value: '', type:match[1].match(/\btype="([^"]+)"/)?.[1], focus() {} });
      }
      for (const match of body.matchAll(/<button\b([^>]*)>/g)) {
        const id = match[1].match(/\bid="([^"]+)"/)?.[1];
        const mode = match[1].match(/\bdata-auth-mode="([^"]+)"/)?.[1];
        const passwordToggle=match[1].match(/\bdata-password-toggle="([^"]+)"/)?.[1];
        const attrs={};for(const attr of match[1].matchAll(/([\w-]+)="([^"]*)"/g))attrs[attr[1]]=attr[2];
        const eyeShow={hidden:false},eyeHide={hidden:true};
        const button = { dataset: { authMode: mode, passwordToggle }, disabled: false, hidden: /(?:^|\s)hidden(?:\s|$)/.test(match[1]), handlers: {}, attrs, setAttribute(name,value){attrs[name]=value;}, querySelector(selector){return selector==='[data-eye-show]'?eyeShow:eyeHide;}, addEventListener(type, cb) { this.handlers[type] = cb; } };
        buttons.push(button); if (id) byId.set(id, button);
      }
      form = { byId, isConnected: true, closest: () => ({ classList: { contains: () => open } }),
        elements: { namedItem: name => inputs.get(name) || null },
        querySelectorAll: selector => selector === 'button' ? buttons : selector === '[data-password-toggle]' ? buttons.filter(b=>b.dataset.passwordToggle) : buttons.filter(b => b.dataset.authMode),
        querySelector: selector => byId.get(selector.slice(1)) || null,
      };
    },
    closeModal() { closeCount++; open = false; },
    onSession(next) { sessions.push(next); }, platformSignOut() {},
  });
  return {
    website, sessions, assigned,
    get title() { return title; }, get body() { return body; }, get message() { return message; }, get expiry() { return expiry; },
    get closeCount() { return closeCount; }, get form() { return form; },
    set(name, value) { form.elements.namedItem(name).value = value; },
    async submit() { return form.onsubmit({ preventDefault() {} }); },
    resend() { return form.byId.get('websiteResendCode'); },
    socialButton(id) { return form.byId.get('social-'+id); },
    clickSocial(id) { return form.byId.get('social-'+id).handlers.click(); },
    switchMode(mode) { form.querySelectorAll('[data-auth-mode]').find(b => b.dataset.authMode === mode).onclick(); },
    clockAdvance,
  };
}
function startSignup(f) { f.website.show('sign-up'); f.set('email', sampleEmail); f.set('password', samplePassword); f.set('passwordConfirmation', samplePassword); }

const asPlain = value => JSON.parse(JSON.stringify(value));
const flush = () => new Promise(resolve => setImmediate(resolve));

test('signup requires matching password confirmation before making a request; login is unchanged', async () => {
  let calls = 0;
  const f = fixture({ signUp: async payload => { calls++; assert.equal('passwordConfirmation' in payload, false); return ok({ session: null }); } });
  startSignup(f);
  assert.match(f.body, /name="passwordConfirmation" autocomplete="new-password" minlength="8"/);
  f.set('passwordConfirmation', 'Different-password');
  await f.submit(); assert.equal(calls, 0); assert.equal(f.message.error, true); assert.match(f.message.textContent, /не совпадают/);
  f.set('passwordConfirmation', samplePassword); await f.submit(); assert.equal(calls, 1);
  f.website.show('sign-in'); assert.doesNotMatch(f.body, /passwordConfirmation/);
});

test('signup immediately opens the code form even with no response, deduplicates clicks, and accepts a delivered code', async () => {
  let finish, signups = 0, verifies = 0;
  const f = fixture({ signUp: () => {signups++;return new Promise(resolve => { finish = resolve; });}, verifyOtp: async () => {verifies++;return ok({ session });} });
  startSignup(f);
  const oldForm = f.form;
  f.submit(); // Do not await registration result.
  assert.equal(f.title, 'Подтвердите почту');
  assert.match(f.message.textContent, /Отправляем код/);
  assert.equal(f.resend().disabled, true);
  assert.ok(f.form.querySelectorAll('button').some(b => !b.disabled));
  await oldForm.onsubmit({preventDefault(){}}); assert.equal(signups, 1);
  f.switchMode('sign-up'); f.set('password', samplePassword); f.set('passwordConfirmation', samplePassword); await f.submit();
  assert.equal(signups, 1, 'same email within cooldown does not submit again');
  f.clockAdvance(25000); await flush();
  assert.match(f.message.textContent, /Ответ сервера задерживается/);
  assert.equal(f.message.error, false);
  f.set('otp','012345'); await f.submit(); assert.equal(verifies,1); assert.equal(f.closeCount,1);
  finish(ok({ session: null })); await flush();
  assert.equal(f.closeCount, 1); assert.equal(f.sessions.length,1);
});

test('explicit signup error is visible without blocking code entry; weak password can be corrected immediately', async () => {
  let calls = 0;
  const f = fixture({ signUp: async () => ++calls === 1 ? { data: null, error: { code: 'weak_password' } } : ok({ session:null }) });
  startSignup(f); f.submit(); assert.equal(f.title,'Подтвердите почту'); await flush();
  assert.equal(f.message.error,true); assert.match(f.message.textContent,/надёжный пароль/);
  f.switchMode('sign-up'); f.set('password', samplePassword); f.set('passwordConfirmation', samplePassword); f.submit(); await flush();
  assert.equal(calls,2); assert.equal(f.title,'Подтвердите почту'); assert.match(f.message.textContent,/Введите код/);
});

test('late background signup for another email cannot replace current confirmation state', async () => {
  let completeFirst, completeSecond;
  const f = fixture({signUp: payload => new Promise(resolve => {if(payload.email===sampleEmail)completeFirst=resolve;else completeSecond=resolve;})});
  startSignup(f); f.submit(); f.switchMode('sign-up'); f.set('email','different@example.invalid'); f.set('password',samplePassword); f.set('passwordConfirmation',samplePassword); f.submit();
  completeFirst({error:{code:'weak_password'}}); await flush();
  assert.equal(f.form.elements.namedItem('email').value,'different@example.invalid'); assert.match(f.message.textContent,/Отправляем код/);assert.equal(f.message.error,false);
  completeSecond(ok({session:null}));await flush();assert.match(f.message.textContent,/Введите код/);
});

test('email Auth fetch deadline aborts only signup/verify/resend/otp and is wired to production SDK', async () => {
  let timeouts = [], observed = [];
  const context = vm.createContext({ window: {}, URL, location: { origin: 'https://redaktop.pro' }, AbortController,
    setTimeout(fn, delay) { const t = { fn, delay, cleared: false }; timeouts.push(t); return t; }, clearTimeout(t) { if(t)t.cleared = true; },
    fetch: (input, config) => { observed.push([input, config]);
      if (!config.signal) return Promise.resolve('passthrough');
      return new Promise((resolve,reject) => config.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
    },
  });
  vm.runInContext(code, context);
  const request = context.window.redaktopWebsiteAuthFetch;
  assert.equal(await request('https://auth.example.invalid/auth/v1/token'), 'passthrough');
  assert.equal(await request('https://auth.example.invalid/storage/v1/object'), 'passthrough');
  assert.equal(timeouts.length, 0);
  for (const action of ['signup', 'verify', 'resend', 'otp']) {
    const pending = request(`https://auth.example.invalid/auth/v1/${action}`, {method:'POST'});
    assert.equal(timeouts.at(-1).delay, 20000); assert.equal(observed.at(-1)[1].signal.aborted, false);
    timeouts.at(-1).fn(); await assert.rejects(pending,/aborted/); assert.equal(timeouts.at(-1).cleared,true);
  }
  assert.match(fs.readFileSync(path.join(root,'index.html'),'utf8'), /global:\{fetch:window.redaktopWebsiteAuthFetch\}/);
});

test('signup shows an OTP input; verification uses same email and actual returned session', async () => {
  const requests = [];
  const f = fixture({
    signUp: async payload => { requests.push(asPlain(payload)); return ok({ session: null }); },
    verifyOtp: async payload => { requests.push(asPlain(payload)); return ok({ session }); },
  });
  startSignup(f); await f.submit();
  assert.equal(f.title, 'Подтвердите почту');
  assert.match(f.body, /autocomplete="one-time-code"/);
  assert.match(f.body, /name="email" autocomplete="email" readonly/);
  assert.doesNotMatch(f.body, /name="password"/);
  assert.equal(f.form.elements.namedItem('email').value, sampleEmail);
  assert.equal(f.sessions.length, 0, 'signup alone cannot authenticate');
  f.set('otp', '012345'); await f.submit();
  assert.deepEqual(requests, [
    { email: sampleEmail, password: samplePassword, options: { emailRedirectTo: 'https://redaktop.pro/?template=gift_under_tree' } },
    { email: sampleEmail, token: '012345', type: 'email' },
  ]);
  assert.equal(f.sessions[0], session);
  assert.equal(f.closeCount, 1);
});

test('invalid, expired and missing-session OTP results never authorize or close the form', async () => {
  let calls = 0;
  const f = fixture({
    signUp: async () => ok({ session: null }),
    verifyOtp: async () => ++calls === 1 ? { data: null, error: { code: 'otp_expired' } } : ok({ session: null }),
  });
  startSignup(f); await f.submit();
  f.set('otp', 'x'); await f.submit();
  assert.equal(calls, 0);
  f.set('otp', '012345'); await f.submit();
  assert.equal(f.message.error, true);
  assert.match(f.message.textContent, /неверный или срок действия истёк/);
  await f.submit();
  assert.equal(f.message.error, true);
  assert.equal(f.sessions.length, 0);
  assert.equal(f.closeCount, 0);
});

test('resend uses signup API, locks local cooldown and respects server rate limits', async () => {
  let resends = 0;
  const f = fixture({
    signUp: async () => ok({ session: null }),
    resend: async payload => { resends++; assert.deepEqual(asPlain(payload), { type: 'signup', email: sampleEmail, options: { emailRedirectTo: 'https://redaktop.pro/?template=gift_under_tree' } }); return { error: { code: 'over_email_send_rate_limit' } }; },
  });
  startSignup(f); await f.submit();
  assert.equal(f.resend().disabled, true);
  await f.resend().onclick(); assert.equal(resends, 0);
  f.clockAdvance(60000); assert.equal(f.resend().disabled, false);
  await f.resend().onclick();
  assert.equal(resends, 1);
  assert.equal(f.resend().disabled, true);
  assert.equal(f.message.error, true);
  assert.match(f.message.textContent, /Новый код пока не отправлен/);
  await f.resend().onclick(); assert.equal(resends, 1);
});

test('existing unconfirmed account can request a new signup code; existing confirmed login still uses password', async () => {
  let resends = 0, signIns = 0;
  const f = fixture({
    signInWithPassword: async () => ++signIns === 1 ? { data: null, error: { code: 'email_not_confirmed' } } : ok({ session }),
    resend: async () => { resends++; return ok({}); },
  });
  f.website.show(); f.set('email', sampleEmail); f.set('password', samplePassword); await f.submit();
  assert.equal(f.title, 'Подтвердите почту');
  assert.equal(f.resend().disabled, false);
  await f.resend().onclick(); assert.equal(resends, 1);
  f.switchMode('sign-in'); f.set('password', samplePassword); await f.submit();
  assert.equal(f.sessions[0].user.id, session.user.id); assert.equal(f.closeCount, 1);
});

test('stale signup completion cannot replace a different open form', async () => {
  let finish;
  const f = fixture({ signUp: () => new Promise(resolve => { finish = resolve; }) });
  startSignup(f); const pending = f.submit();
  f.website.show('sign-in'); finish(ok({ session: null })); await pending; await flush();
  assert.equal(f.title, 'Войти'); assert.equal(f.closeCount, 0);
});

test('legacy password recovery still sends a callback URL and does not add OTP signup fields', async () => {
  let requested;
  const f = fixture({ resetPasswordForEmail: async (email, options) => { requested = {email, ...options}; return ok({}); } });
  f.website.show('reset'); f.set('email', sampleEmail); await f.submit();
  assert.deepEqual(asPlain(requested), { email: sampleEmail, redirectTo: 'https://redaktop.pro/?auth=recovery&template=gift_under_tree' });
  assert.equal(f.title, 'Войти'); assert.equal(f.sessions.length, 0);
});

test('real Supabase SDK verifies code and saves session while its signup HTTP response remains pending', async () => {
  const requests = [], store = new Map();
  let releaseSignup, observedSignup; const signupStarted = new Promise(resolve => {observedSignup=resolve;});
  const auth = createClient('https://auth-test.example.invalid', 'unit-test-key', {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce', storage: { getItem: key => store.get(key) || null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) } },
    global: { fetch: async (input, config) => {
      const url = new URL(input);
      requests.push({ path: url.pathname, data: JSON.parse(config.body || '{}') });
      if (url.pathname.endsWith('/signup')) {
        return new Promise(resolve => { releaseSignup = () => resolve(new Response(JSON.stringify(session.user), { status: 200, headers: { 'Content-Type': 'application/json' } })); observedSignup(); });
      }
      assert.ok(url.pathname.endsWith('/verify'), `Unexpected request ${url.pathname}`);
      return new Response(JSON.stringify(session), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } },
  }).auth;
  const f = fixture(auth);
  startSignup(f); f.submit(); assert.equal(f.title, 'Подтвердите почту');
  await signupStarted; // request reached network fixture, but response is deliberately held
  f.set('otp', '012345'); await f.submit();
  assert.equal(f.closeCount, 1);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].path, '/auth/v1/signup');
  assert.equal(requests[0].data.email, sampleEmail);
  assert.equal(requests[0].data.password, samplePassword);
  assert.equal('passwordConfirmation' in requests[0].data, false);
  assert.equal(requests[1].path, '/auth/v1/verify');
  assert.deepEqual(requests[1].data, { email: sampleEmail, token: '012345', type: 'email', gotrue_meta_security: {} });
  assert.equal((await auth.getSession()).data.session.user.id, session.user.id);
  releaseSignup(); await flush(); assert.equal((await auth.getSession()).data.session.user.id, session.user.id); assert.equal(f.closeCount,1);
});

test('signup mail template embeds only OTP and translations cover the confirmation UI', () => {
  const template = fs.readFileSync(path.join(root, 'deploy/firstvds/auth-templates/confirm-signup.html'), 'utf8');
  assert.equal(template.match(/{{\s*\.Token\s*}}/g)?.length, 1);
  assert.doesNotMatch(template, /ConfirmationURL|TokenHash|href\s*=/);
  assert.match(template, /lang="en"/); assert.match(template, /lang="es"/);
  const dictionary = fs.readFileSync(path.join(root, 'i18n.js'), 'utf8');
  for (const phrase of ['Подтвердите почту', 'Код из письма', 'Подтвердить код', 'Отправить код повторно', 'Показать пароль', 'Скрыть пароль', 'Изменить данные', 'Код неверный или срок действия истёк. Введите код из последнего письма или запросите новый.']) {
    const line = dictionary.split('\n').find(row => row.startsWith(phrase + '|'));
    assert.ok(line, `Missing translation: ${phrase}`); assert.equal(line.split('|').length, 3);
  }
});


test('VK and Yandex render immediately on canonical sign-in/signup even if discovery hangs; Telegram remains visible', async () => {
  const base='https://supabase-ru.redaktop.pro/social';
  const f=fixture({}, {socialBase:base,providerFetch:()=>new Promise(()=>{})});
  for(const mode of ['sign-in','sign-up']) {
    f.website.show(mode);
    assert.equal(f.socialButton('yandex').hidden,false);assert.equal(f.socialButton('vk').hidden,false);
    assert.match(f.body,/id="websiteTelegramLogin"/);
    f.clickSocial('vk');f.clickSocial('yandex');
  }
  assert.deepEqual(f.assigned,[base+'/vk/start',base+'/yandex/start',base+'/vk/start',base+'/yandex/start']);
});

test('social starts are restricted to fixed provider base and canonical origin; discovery errors do not hide known providers', async () => {
  const base='https://supabase-ru.redaktop.pro/social';
  const f=fixture({}, {socialBase:base,providerFetch:()=>Promise.reject(new Error('network'))}); f.website.show(); await flush();assert.equal(f.socialButton('vk').hidden,false);
  const offline=fixture({}, {socialBase:base,online:false});offline.website.show();offline.clickSocial('yandex');assert.equal(offline.assigned.length,0);assert.match(offline.message.textContent,/Нет подключения/);
  for(const opts of [{socialBase:'https://example.invalid/social'},{socialBase:base,initialUrl:'https://www.redaktop.pro/'}]) {const unsafe=fixture({},opts);unsafe.website.show();assert.equal(unsafe.socialButton('vk').hidden,true); unsafe.clickSocial('vk');assert.equal(unsafe.assigned.length,0);}
  const removed=fixture({}, {socialBase:base,providerFetch:async()=>({ok:true,json:async()=>['vk']})});removed.website.show();await flush();assert.equal(removed.socialButton('yandex').hidden,true);assert.equal(removed.socialButton('vk').hidden,false);removed.website.show('sign-up');assert.equal(removed.socialButton('yandex').hidden,true);
});

test('Russian is first visit default regardless browser locale; manual saved English/Spanish are preserved', () => {
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');const i18n=fs.readFileSync(path.join(root,'i18n.js'),'utf8');
  assert.match(html,/<html lang="ru">/);assert.match(html,/value="ru" selected/);assert.match(html,/RedaktopI18n.init\(\{fallback:"ru"/);
  const elem={nodeType:1,closest:()=>false,hasAttribute:()=>false,childNodes:[]};
  for (const saved of [null,'en','es','invalid']) {
    let value=saved, change;const select={value:'',addEventListener(_type,cb){change=cb;}};const doc={documentElement:{},body:elem,head:{querySelector:()=>elem},getElementById:()=>select};
    const ctx=vm.createContext({window:{},document:doc,navigator:{language:'en-US'},localStorage:{getItem:()=>value,setItem(_k,v){value=v;}},Node:{ELEMENT_NODE:1,TEXT_NODE:3},MutationObserver:class{observe(){}}});vm.runInContext(i18n,ctx);
    const lang=ctx.window.RedaktopI18n;lang.init({fallback:'ru',onChange(){}});assert.equal(lang.language,['en','es'].includes(saved)?saved:'ru');
    select.value='es';change();assert.equal(lang.language,'es');assert.equal(value,'es');
  }
});


test('each password has an accessible independent eye toggle, starts hidden, and never submits', () => {
  const f=fixture({});
  for(const mode of ['sign-in','sign-up','recovery']) {
    f.website.show(mode);
    const toggles=f.form.querySelectorAll('[data-password-toggle]');assert.equal(toggles.length,mode==='sign-up'?2:1);
    for (const toggle of toggles) {
      const input=f.form.elements.namedItem(toggle.dataset.passwordToggle);assert.equal(input.type,'password');
      assert.equal(toggle.attrs.type,'button');assert.equal(toggle.attrs['aria-pressed'],'false');assert.ok(toggle.attrs['aria-controls']);
      toggle.onclick();assert.equal(input.type,'text');assert.equal(toggle.attrs['aria-label'],'Скрыть пароль');assert.equal(toggle.attrs['aria-pressed'],'true');assert.equal(toggle.querySelector('[data-eye-hide]').hidden,false);
      if(mode==='sign-up'&&toggle.dataset.passwordToggle==='password')assert.equal(f.form.elements.namedItem('passwordConfirmation').type,'password');
      toggle.onclick();assert.equal(input.type,'password');assert.equal(toggle.attrs['aria-label'],'Показать пароль');assert.equal(toggle.attrs['aria-pressed'],'false');
    }
  }
  f.website.show('sign-up');assert.equal(f.form.elements.namedItem('password').type,'password');
  f.website.show('confirm','',sampleEmail);assert.equal(f.form.querySelectorAll('[data-password-toggle]').length,0);
});

test('new explicit registration after cooldown requests a new code, only latest provider token verifies', async () => {
  let calls=0, currentCode;
  const f=fixture({signUp:async()=>{calls++;currentCode=calls===1?'111111':'222222';return ok({session:null});},verifyOtp:async({token})=>token===currentCode?ok({session}):{error:{code:'otp_expired'}}});
  startSignup(f);f.submit();await flush();assert.equal(calls,1);assert.match(f.expiry.textContent,/3:00/);
  f.switchMode('sign-up');f.set('password',samplePassword);f.set('passwordConfirmation',samplePassword);f.submit();await flush();assert.equal(calls,1);assert.match(f.message.textContent,/Новый код ещё не отправлен/);
  f.clockAdvance(60000);assert.match(f.expiry.textContent,/2:00/);
  f.switchMode('sign-up');f.set('password',samplePassword);f.set('passwordConfirmation',samplePassword);f.submit();await flush();assert.equal(calls,2);assert.match(f.message.textContent,/Предыдущий код больше не действует/);assert.match(f.expiry.textContent,/3:00/);
  f.set('otp','111111');await f.submit();assert.equal(f.closeCount,0);assert.match(f.message.textContent,/срок действия истёк/);
  f.set('otp','222222');await f.submit();assert.equal(f.closeCount,1);
});

test('rate-limited resend preserves the prior code window; successful resend rotates and resets timer',async()=>{
  let currentCode='111111',resends=0;
  const f=fixture({signUp:async()=>ok({session:null}),resend:async()=>{resends++;if(resends===1)return {error:{code:'over_email_send_rate_limit'}};currentCode='222222';return ok({});},verifyOtp:async({token})=>token===currentCode?ok({session}):{error:{code:'otp_expired'}}});
  startSignup(f);f.submit();await flush();f.clockAdvance(60000);assert.match(f.expiry.textContent,/2:00/);
  f.set('otp','111111');await f.resend().onclick();assert.equal(resends,1);assert.equal(currentCode,'111111');assert.match(f.expiry.textContent,/2:00/);assert.match(f.message.textContent,/Новый код пока не отправлен/);
  f.clockAdvance(60000);assert.match(f.expiry.textContent,/1:00/);
  await f.resend().onclick();assert.equal(resends,2);assert.equal(currentCode,'222222');assert.match(f.expiry.textContent,/3:00/);assert.match(f.message.textContent,/Предыдущий код больше не действует/);
  f.set('otp','111111');await f.submit();assert.equal(f.closeCount,0);f.set('otp','222222');await f.submit();assert.equal(f.closeCount,1);
});

test('3-minute countdown is advisory; no local acceptance or rejection of OTP, server expiry message shown',async()=>{
  let verifies=0;
  const f=fixture({signUp:async()=>ok({session:null}),verifyOtp:async()=>{verifies++;return {error:{code:'otp_expired'}};}});
  startSignup(f);f.submit();await flush();f.clockAdvance(180000);assert.match(f.expiry.textContent,/прошло 3 минуты/);
  f.set('otp','012345');await f.submit();assert.equal(verifies,1);assert.match(f.message.textContent,/срок действия истёк/);assert.equal(f.closeCount,0);
  const compose=fs.readFileSync(path.join(root,'deploy/firstvds/auth-email-otp.compose.yml'),'utf8');assert.match(compose,/GOTRUE_MAILER_OTP_EXP: '180'/);
});

test('Yandex linking asks explicitly, signs in to an existing email only, then completes with the proven session', async () => {
  const email='alpha.test@yandex.ru';const proven={...session,user:{id:'canonical-id',email}};
  let current=null, sends=0, verifies=0, requests=[];
  const f=fixture({onAuthStateChange(){},getSession:async()=>ok({session:current}),
    signInWithOtp:async p=>{sends++;assert.equal(p.email,email);assert.equal(p.options.shouldCreateUser,false);return ok({session:null});},
    verifyOtp:async p=>{verifies++;assert.deepEqual(asPlain(p),{email,token:'123456',type:'email'});current=proven;return ok({session:proven});}},
    {initialUrl:'https://redaktop.pro/?social=link',socialBase:'https://supabase-ru.redaktop.pro/social',providerFetch:async(url,opts)=>{
      if(!url.includes("/yandex/link/"))return {ok:true,json:async()=>["yandex","vk"]};
      requests.push([url,opts]);return {ok:true,json:async()=>url.endsWith('prepare')?{email}:{linked:true}};
    }});
  await f.website.init();assert.equal(f.title,'Привязать Яндекс ID');assert.equal(sends,0);assert.equal(requests.length,0);
  f.set('email',email);await f.submit();await flush();assert.equal(sends,1);assert.match(f.body,/name="otp"/);assert.equal(requests.length,1);
  assert.deepEqual(JSON.parse(requests[0][1].body),{email});assert.equal(requests[0][1].credentials,'include');
  f.set('otp','123456');await f.submit();assert.equal(verifies,1);assert.equal(requests.length,2);
  assert.match(requests[1][0],/\/complete$/);assert.equal(requests[1][1].headers.Authorization,'Bearer '+proven.access_token);assert.equal(f.closeCount,1);
  assert.equal(f.sessions.at(-1).user.id,'canonical-id');
});
