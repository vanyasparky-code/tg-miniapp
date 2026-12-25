(function () {
  // Limit only the email confirmation HTTP calls. Other Auth, Storage and API requests keep their existing behavior.
  window.redaktopWebsiteAuthFetch = async function (input, init = {}) {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url, location.origin);
    if (!/\/auth\/v1\/(signup|verify|resend|otp)$/.test(url.pathname)) return fetch(input, init);
    const controller = new AbortController();
    const previous = init.signal || (typeof input === "object" && input?.signal);
    const propagateAbort = () => controller.abort(previous?.reason);
    if (previous?.aborted) propagateAbort();
    else previous?.addEventListener?.("abort", propagateAbort, { once: true });
    const timeout = setTimeout(() => controller.abort(), 20_000);
    try { return await fetch(input, { ...init, signal: controller.signal }); }
    finally { clearTimeout(timeout); previous?.removeEventListener?.("abort", propagateAbort); }
  };
  window.createWebsiteAuth = function ({ auth, openModal, closeModal, onSession, platformSignOut, telegramSignIn, socialBase, loadProviders = async () => ({}) }) {
    let revision = 0;
    let session = null;
    let googleEnabled = false;
    const resendDelayMs = 60_000;
    const emailCodeLifetimeMs = 180_000; // Matches deployed GoTrue GOTRUE_MAILER_OTP_EXP=180; server is authoritative.
    const resendAfter = new Map();
    const signupAttempts = new Map();
    const codeWindows = new Map();
    let resendTimer;
    const emailKey = value => value.trim().toLowerCase();
    const nextResend = email => resendAfter.get(emailKey(email)) || 0;
    function postponeResend(email) {
      resendAfter.set(emailKey(email), Date.now() + resendDelayMs);
      // Only a short in-memory cooldown; the Auth server applies the real rate limits.
      for (const [key, until] of resendAfter) if (until <= Date.now()) resendAfter.delete(key);
    }
    function beginCodeWindow(email) {
      const key = emailKey(email);
      for (const [otherKey, value] of codeWindows) if (otherKey !== key && value.end <= Date.now()) codeWindows.delete(otherKey);
      const previous = codeWindows.get(key);
      const window = { end: Date.now() + emailCodeLifetimeMs };
      codeWindows.set(key, window);
      return { key, previous, window };
    }
    function settleCodeWindow(request, sent) {
      // A server error/rate limit means no confirmed new code. Keep the prior timer.
      // An uncertain network response may still have delivered a code; leave the request timer as advisory.
      if (codeWindows.get(request.key) !== request.window || sent !== false) return;
      if (request.previous) codeWindows.set(request.key, request.previous); else codeWindows.delete(request.key);
    }
    function passwordField({ name, label, autocomplete, minimum = false, described = false }) {
      const id = name === "passwordConfirmation" ? "websitePasswordConfirmation" : "websitePassword";
      return `<div class="auth-password-field"><label for="${id}">${label}</label>
        <div class="auth-password-box"><input id="${id}" class="input" type="password" name="${name}" autocomplete="${autocomplete}" ${minimum ? 'minlength="8"' : ""} ${described ? 'aria-describedby="websiteAuthMessage"' : ""} required>
        <button type="button" class="auth-password-toggle" data-password-toggle="${name}" aria-controls="${id}" aria-label="Показать пароль" title="Показать пароль" aria-pressed="false">
          <span data-eye-show aria-hidden="true"><i data-lucide="eye"></i></span><span data-eye-hide aria-hidden="true" hidden><i data-lucide="eye-off"></i></span>
        </button></div></div>`;
    }
    const socialNames = { yandex: "Яндекс ID", vk: "VK ID" };
    const trustedSocialBase = "https://supabase-ru.redaktop.pro/social";
    const socialEnabled = location.origin === "https://redaktop.pro" && socialBase === trustedSocialBase;
    // Both configured providers render immediately; discovery is best-effort, never a UI availability gate.
    const social = new Set(socialEnabled ? Object.keys(socialNames) : []);
    if (socialEnabled) {
      Promise.resolve().then(() => fetch(trustedSocialBase + "/providers", {
        ...(typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(6000) } : {}),
      })).then(response => response.ok ? response.json() : null)
        .then(ids => {
          if (!Array.isArray(ids) || !ids.every(id => typeof id === "string")) return;
          for (const id of Object.keys(socialNames)) {
            const enabled = ids.includes(id);
            if (enabled) social.add(id); else social.delete(id);
            const button = document.getElementById("social-" + id);
            if (button) button.hidden = !enabled;
          }
        }).catch(() => {});
    }
    const providersReady = Promise.resolve().then(loadProviders).then(settings => {
      googleEnabled = settings?.external?.google === true;
      const button = document.getElementById("websiteGoogleLogin");
      if (button) button.hidden = !googleEnabled;
    }).catch(() => {});
    const formTitle = {
      "sign-in": "Войти",
      "sign-up": "Создать аккаунт",
      confirm: "Подтвердите почту",
      reset: "Сбросить пароль",
      recovery: "Новый пароль",
    };
    const errors = {
      invalid_credentials: "Неверная почта или пароль",
      email_not_confirmed: "Сначала подтвердите почту",
      weak_password: "Используйте более надёжный пароль",
      over_email_send_rate_limit: "Слишком много попыток. Попробуйте позже.",
      over_request_rate_limit: "Слишком много попыток. Попробуйте позже.",
      otp_expired: "Ссылка истекла. Запросите новую.",
      otp_disabled: "Подтверждение кодом временно недоступно.",
      email_address_not_authorized: "Отправка писем пока не настроена. Обратитесь в поддержку.",
      email_address_invalid: "Проверьте адрес электронной почты.",
    };

    function callbackUrl(recovery = false) {
      const url = new URL(location.pathname, location.origin);
      if (recovery) url.searchParams.set("auth", "recovery");
      for (const key of ["template", "startapp"]) {
        const value = new URLSearchParams(location.search).get(key);
        if (value) url.searchParams.set(key, value);
      }
      return url.href;
    }

    function updateSession(nextSession) {
      session = nextSession;
      return onSession(nextSession);
    }

    const waitingForCode = "Отправляем код. Как только письмо придёт, введите его.";
    const delayedSignup = "Ответ сервера задерживается. Если письмо уже пришло, введите код или запросите новый.";
    const codeSent = "Введите код из последнего письма. Если вы уже зарегистрированы, войдите с паролем.";
    const newCodeSent = "Если почта ещё не подтверждена, новый код отправлен. Предыдущий код больше не действует.";
    const repeatWait = "Новый код ещё не отправлен. Дождитесь окончания таймера повторной отправки.";
    const rateLimited = "Новый код пока не отправлен. Дождитесь окончания таймера и попробуйте снова.";
    async function sendSignup(credentials, attempt) {
      const key = emailKey(credentials.email);
      let timer;
      function finish(message, isError = false, retrySignup = false, sent = null) {
        if (signupAttempts.get(key) !== attempt) return;
        settleCodeWindow(attempt.codeRequest, sent);
        attempt.message = message;
        attempt.isError = isError;
        attempt.sending = false;
        if (retrySignup) {
          signupAttempts.delete(key);
          resendAfter.delete(key);
        }
        attempt.notify?.();
      }
      try {
        const result = await Promise.race([
          auth.signUp({ ...credentials, options: { emailRedirectTo: callbackUrl() } }),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Signup response timed out")), 25_000); }),
        ]);
        if (result.error) {
          const code = result.error.code;
          const correctable = ["weak_password", "email_address_invalid", "validation_failed", "signup_disabled", "email_address_not_authorized"].includes(code);
          if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit") finish(rateLimited, true, false, false);
          else if (errors[code]) finish(errors[code], true, correctable, false);
          else if (result.error.name === "AuthRetryableFetchError" || !code) finish(delayedSignup);
          else finish("Не удалось отправить код. Проверьте данные и попробуйте ещё раз.", true, true, false);
          return;
        }
        // With email confirmation enabled, signUp does not authenticate. Only a verified code may open an account.
        finish(attempt.repeated ? newCodeSent : codeSent, false, false, true);
      } catch {
        // Network errors/timeouts do NOT prove mail was not sent; leave the code form usable.
        finish(delayedSignup);
      } finally { clearTimeout(timer); }
    }
    function beginSignup(credentials) {
      const key = emailKey(credentials.email);
      for (const [otherKey] of signupAttempts) {
        if (otherKey !== key && nextResend(otherKey) <= Date.now()) signupAttempts.delete(otherKey);
      }
      const existing = signupAttempts.get(key);
      if (nextResend(credentials.email) > Date.now()) {
        show("confirm", existing?.sending ? waitingForCode : repeatWait, credentials.email, existing || null);
        return;
      }
      const repeated = !!existing || codeWindows.has(key);
      const attempt = { message: waitingForCode, isError: false, sending: true, notify: null, repeated, codeRequest: beginCodeWindow(credentials.email) };
      signupAttempts.set(key, attempt);
      postponeResend(credentials.email);
      // Open the code form immediately, before any network promise settles.
      show("confirm", attempt.message, credentials.email, attempt);
      // Password is kept only in this request, not in UI state, storage or the pending-attempt map.
      void sendSignup(credentials, attempt);
    }

    function show(nextMode = "sign-in", message = "", email = "", signupAttempt = null) {
      const mode = nextMode;
      revision++;
      clearTimeout(resendTimer);
      const confirming = mode === "confirm";
      const needsEmail = mode !== "recovery";
      const needsPassword = !["reset", "confirm"].includes(mode);
      const buttonText = confirming ? "Подтвердить код" : mode === "reset" ? "Отправить ссылку" : mode === "recovery" ? "Сохранить пароль" : formTitle[mode];
      openModal({
        title: formTitle[mode],
        body: `
          <form id="websiteAuthForm" class="auth-form">
            ${needsEmail ? `<label><span>Электронная почта</span><input class="input" type="email" name="email" autocomplete="email" ${confirming ? "readonly" : ""} required></label>` : ""}
            ${mode === "sign-up" ? '<button class="auth-existing-link" type="button" data-auth-mode="sign-in">Уже есть аккаунт? Войдите с паролем.</button>' : ""}
            ${confirming ? '<label><span>Код из письма</span><input class="input" type="text" name="otp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" minlength="6" maxlength="10" aria-describedby="websiteCodeExpiry websiteAuthMessage" required></label><p class="auth-code-expiry" id="websiteCodeExpiry" aria-live="off"></p>' : ""}
            ${needsPassword ? passwordField({ name:"password", label:mode === "recovery" ? "Новый пароль" : "Пароль", autocomplete:mode === "sign-in" ? "current-password" : "new-password", minimum:mode !== "sign-in" }) : ""}
            ${mode === "sign-up" ? passwordField({ name:"passwordConfirmation", label:"Подтвердите пароль", autocomplete:"new-password", minimum:true, described:true }) : ""}
            <p class="auth-message" id="websiteAuthMessage" role="status" hidden></p>
            <button type="submit" class="button primary full">${buttonText}</button>
            ${mode === "sign-in" || mode === "sign-up" ? Object.entries(socialNames).map(([id, name]) =>
              `<button type="button" class="button secondary full" id="social-${id}" ${social.has(id) ? "" : "hidden"}>Продолжить с ${name}</button>`
            ).join("") : ""}
            ${mode === "sign-in" || mode === "sign-up" ? `<button type="button" class="button secondary full" id="websiteGoogleLogin" ${googleEnabled ? "" : "hidden"}><i data-lucide="globe"></i>Продолжить с Google</button>` : ""}
            <div class="auth-links">
              ${mode === "sign-in" ? '<button type="button" data-auth-mode="sign-up">Создать аккаунт</button><button type="button" data-auth-mode="reset">Забыли пароль?</button><button type="button" id="websiteTelegramLogin">Войти через Telegram</button>' : ""}
              ${confirming ? '<button type="button" id="websiteResendCode">Отправить код повторно</button><button type="button" data-auth-mode="sign-up">Изменить данные</button>' : ""}
              ${mode === "sign-up" ? '<button type="button" id="websiteTelegramLogin">Войти через Telegram</button>' : ""}
              ${mode === "sign-up" || mode === "reset" || confirming ? '<button type="button" data-auth-mode="sign-in">Вернуться ко входу</button>' : ""}
            </div>
          </form>`,
      });

      const form = document.getElementById("websiteAuthForm");
      const emailInput = form.elements.namedItem("email");
      if (emailInput) emailInput.value = email;
      const messageEl = document.getElementById("websiteAuthMessage");
      function report(value, isError = false) {
        messageEl.textContent = value;
        messageEl.hidden = !value;
        messageEl.classList.toggle("error", isError);
      }
      report(message, signupAttempt?.isError === true);
      const current = revision;
      const isCurrent = () => current === revision && form.isConnected && form.closest(".modal-backdrop")?.classList.contains("open");
      let busy = false;
      let userInteracted = false;
      if (signupAttempt) signupAttempt.notify = () => {
        if (isCurrent()) {
          if (!busy && !userInteracted) report(signupAttempt.message, signupAttempt.isError);
          refreshResend();
        }
      };
      const resendButton = form.querySelector("#websiteResendCode");
      const expiryText = document.getElementById("websiteCodeExpiry");
      function refreshResend() {
        if (!resendButton || !isCurrent()) return;
        clearTimeout(resendTimer);
        const wait = nextResend(email) - Date.now();
        resendButton.disabled = busy || wait > 0;
        resendButton.textContent = wait > 0 ? `Отправить новый код через ${Math.ceil(wait/1000)} с` : "Отправить код повторно";
        const codeWindow = codeWindows.get(emailKey(email));
        const remaining = codeWindow ? codeWindow.end - Date.now() : 0;
        if (expiryText) {
          const seconds = Math.max(0, Math.ceil(remaining/1000));
          const clock = `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`;
          expiryText.textContent = !codeWindow ? "Код действует 3 минуты с момента отправки." : remaining > 0 ? `Осталось примерно ${clock}` : "С момента запроса прошло 3 минуты. Запросите новый код.";
        }
        // Client estimate starts when requested; don't reject a code locally, since issuance may be delayed.
        if (wait > 0 || remaining > 0) resendTimer = setTimeout(refreshResend, Math.min(1000, ...[wait,remaining].filter(value=>value>0)));
      }
      const run = async (action, fallback, { pending = "", timeoutMs = 0 } = {}) => {
        if (busy || !isCurrent()) return;
        busy = true;
        let deadline;
        let expired = false;
        const active = () => !expired && isCurrent();
        const buttons = [...form.querySelectorAll("button")];
        buttons.forEach(button => { button.disabled = true; });
        report(pending);
        try {
          const operation = action(active);
          if (timeoutMs) {
            await Promise.race([operation, new Promise((_, reject) => {
              deadline = setTimeout(() => { expired = true; reject(new Error("Auth request timed out")); }, timeoutMs);
            })]);
          } else await operation;
        } catch (error) {
          if (isCurrent()) {
            const message = confirming && error.code === "otp_expired"
              ? "Код неверный или срок действия истёк. Введите код из последнего письма или запросите новый."
              : errors[error.code] || fallback;
            report(message, true);
          }
        } finally {
          clearTimeout(deadline);
          busy = false;
          buttons.forEach(button => { button.disabled = false; });
          refreshResend();
        }
      };
      if (resendButton) {
        refreshResend();
        resendButton.onclick = () => {
          if (nextResend(email) > Date.now()) return;
          userInteracted = true;
          return run(async active => {
            postponeResend(email);
            const codeRequest = beginCodeWindow(email);
            const otp = form.elements.namedItem("otp");
            if (otp) otp.value = "";
            refreshResend();
            const { error } = await auth.resend({ type: "signup", email, options: { emailRedirectTo: callbackUrl() } });
            if (error) {
              if (error.code && error.name !== "AuthRetryableFetchError") settleCodeWindow(codeRequest, false);
              if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
                if (active()) report(rateLimited, true);
                return;
              }
              throw error;
            }
            settleCodeWindow(codeRequest, true);
            if (active()) report(newCodeSent);
          }, "Не удалось отправить код. Проверьте подключение и попробуйте ещё раз.", { pending: "Отправляем код…", timeoutMs: 25_000 });
        };
        form.elements.namedItem("otp")?.focus();
      }

      form.querySelectorAll("[data-password-toggle]").forEach(button => {
        const input = form.elements.namedItem(button.dataset.passwordToggle);
        if (!input) return;
        button.onclick = () => {
          const visible = input.type === "password";
          input.type = visible ? "text" : "password";
          const label = visible ? "Скрыть пароль" : "Показать пароль";
          button.setAttribute("aria-label", label);
          button.setAttribute("title", label);
          button.setAttribute("aria-pressed", String(visible));
          button.querySelector("[data-eye-show]").hidden = visible;
          button.querySelector("[data-eye-hide]").hidden = !visible;
        };
      });
      form.querySelectorAll("[data-auth-mode]").forEach(button => {
        button.onclick = () => {
          const address = emailInput?.value.trim() || "";
          show(button.dataset.authMode, "", address);
        };
      });
      form.querySelector("#websiteTelegramLogin")?.addEventListener("click", telegramSignIn);
      for (const id of Object.keys(socialNames)) {
        form.querySelector("#social-" + id)?.addEventListener("click", () => {
          if (!socialEnabled || !social.has(id)) return;
          if (typeof navigator !== "undefined" && navigator.onLine === false) {
            report("Нет подключения к интернету. Проверьте соединение и попробуйте ещё раз.", true);
            return;
          }
          try { location.assign(trustedSocialBase + "/" + id + "/start"); }
          catch { report("Не удалось открыть вход. Попробуйте ещё раз.", true); }
        });
      }
      form.onsubmit = event => {
        event.preventDefault();
        const credentials = { email: emailInput?.value.trim(), password: form.elements.namedItem("password")?.value };
        const token = form.elements.namedItem("otp")?.value.trim();
        const repeat = form.elements.namedItem("passwordConfirmation");
        if (nextMode === "sign-up") {
          if (busy || !isCurrent()) return;
          if (credentials.password !== repeat?.value) {
            repeat?.setAttribute?.("aria-invalid", "true");
            report("Пароли не совпадают.", true);
            repeat?.focus();
            return;
          }
          repeat?.removeAttribute?.("aria-invalid");
          beginSignup(credentials);
          return;
        }
        if (nextMode === "confirm") userInteracted = true;
        return run(async active => {
          let result;
          if (nextMode === "sign-in") result = await auth.signInWithPassword(credentials);
          if (nextMode === "confirm") {
            if (!/^[0-9]{6,10}$/.test(token || "")) throw Object.assign(new Error("Invalid code format"), { code: "otp_expired" });
            // GoTrue verifies the delivered OTP and returns its real session; no URL/PKCE exchange needed.
            result = await auth.verifyOtp({ email, token, type: "email" });
            if (!result.error && !result.data?.session) throw new Error("Missing verified session");
          }
          if (nextMode === "reset") result = await auth.resetPasswordForEmail(credentials.email, { redirectTo: callbackUrl(true) });
          if (nextMode === "recovery") result = await auth.updateUser({ password: credentials.password });
          if (!active()) return;
          if (result.error) {
            if (nextMode === "sign-in" && result.error.code === "email_not_confirmed") {
              show("confirm", "Введите код из письма или запросите новый.", credentials.email);
              return;
            }
            throw result.error;
          }
          if (nextMode === "reset") show("sign-in", "Если аккаунт существует, мы отправили ссылку на почту.", credentials.email);
          else if (nextMode === "recovery") {
            const { error } = await auth.signOut({ scope: "local" });
            if (error) throw error;
            await updateSession(null);
            show("sign-in", "Пароль обновлён. Войдите с новым паролем.");
          } else {
            if (result.data?.session) await updateSession(result.data.session);
            if (nextMode === "confirm") {
              resendAfter.delete(emailKey(email));
              signupAttempts.delete(emailKey(email));
              codeWindows.delete(emailKey(email));
            }
            if (active()) closeModal();
          }
        }, nextMode === "confirm" ? "Не удалось проверить код. Проверьте интернет и попробуйте ещё раз." : "Не удалось выполнить запрос. Попробуйте ещё раз.",
        nextMode === "confirm" ? { pending: "Проверяем код…", timeoutMs: 25_000 } : {});
      };

      const google = document.getElementById("websiteGoogleLogin");
      if (google) google.onclick = () => run(async () => {
        if (!googleEnabled) return;
        const { error } = await auth.signInWithOAuth({ provider: "google", options: { redirectTo: callbackUrl() } });
        if (error) throw error;
      }, "Не удалось войти через Google.");
    }

    const linkErrors = {
      otp_expired: "Код неверный или срок действия истёк. Запросите новый код.",
      NOT_ELIGIBLE:"Укажите ранее подтверждённую почту этого аккаунта Яндекса.",
      LINK_CONFLICT:"Профили уже связаны или содержат данные. Ничего не объединено. Обратитесь в поддержку.",
      PROOF_REQUIRED:"Не удалось подтвердить владение этой почтой. Войдите заново.",
      PROOF_EXPIRED:"Время подтверждения истекло. Начните вход через Яндекс ID заново.",
      RATE_LIMIT:"Слишком много попыток. Попробуйте позже.",
    };
    async function yandexLinkRequest(action, body, accessToken) {
      if(!socialEnabled)throw Error("Unsupported origin");
      const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
      try {
        const response=await fetch(trustedSocialBase+"/yandex/link/"+action,{method:"POST",credentials:"include",signal:controller.signal,
          headers:{"Content-Type":"application/json",...(accessToken?{Authorization:"Bearer "+accessToken}:{})},body:JSON.stringify(body||{})});
        const data=await response.json();
        if(!response.ok)throw Object.assign(new Error("Yandex link failed"),{code:data.code});
        return data;
      } finally {clearTimeout(timer);}
    }
    function showYandexLink({email="",verify=false,sendCode=false}={}) {
      const current=++revision;clearTimeout(resendTimer);
      openModal({title:"Привязать Яндекс ID",body:`<form id="websiteAuthForm" class="auth-form">
        <p class="auth-message">Подтвердите ранее зарегистрированную почту Яндекса, чтобы история и баланс были общими. Входы через VK и Telegram не изменятся.</p>
        <label><span>Электронная почта</span><input class="input" type="email" name="email" autocomplete="email" ${verify?"readonly":""} required></label>
        ${verify?'<label><span>Код из письма</span><input class="input" type="text" name="otp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" minlength="6" maxlength="10" required></label><p class="auth-code-expiry">Код действует 3 минуты с момента отправки.</p>':""}
        <p class="auth-message" id="websiteAuthMessage" role="status" hidden></p>
        <button type="submit" class="button primary full" id="yandexLinkSubmit">${verify?"Подтвердить код и привязать":"Отправить код"}</button>
        ${verify?'<button type="button" class="button secondary full" id="yandexLinkResend">Отправить код повторно</button>':""}
        <button type="button" class="button secondary full" id="yandexLinkSkip">Продолжить отдельно</button>
      </form>`});
      const form=document.getElementById("websiteAuthForm"),emailInput=form.elements.namedItem("email"),message=document.getElementById("websiteAuthMessage");
      const resend=document.getElementById("yandexLinkResend"),submit=document.getElementById("yandexLinkSubmit"),otp=form.elements.namedItem("otp");
      emailInput.value=email;
      const isCurrent=()=>current===revision&&form.isConnected&&form.closest(".modal-backdrop")?.classList.contains("open");
      let busy=false,provedSession=null,userInteracted=false;
      function report(value,isError=false){message.textContent=value;message.hidden=!value;message.classList.toggle("error",isError);}
      function refreshResend(){if(!resend||!isCurrent())return;clearTimeout(resendTimer);const wait=nextResend(email)-Date.now();resend.disabled=busy||!!provedSession||wait>0;resend.textContent=wait>0?`Отправить новый код через ${Math.ceil(wait/1000)} с`:"Отправить код повторно";if(wait>0)resendTimer=setTimeout(refreshResend,Math.min(1000,wait));}
      async function run(action,fallback){
        if(busy||!isCurrent())return;busy=true;let expired=false,timer;
        const active=()=>!expired&&isCurrent();const buttons=[...form.querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);
        try{await Promise.race([action(active),new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error("Timed out"));},25000);})]);}
        catch(error){if(isCurrent())report(linkErrors[error.code]||errors[error.code]||fallback,true);}
        finally{clearTimeout(timer);busy=false;buttons.forEach(b=>b.disabled=false);refreshResend();}
      }
      async function prepare(address,active){
        const result=await yandexLinkRequest("prepare",{email:address});
        if(typeof result.email!=="string")throw Error("Invalid response");
        if(active())showYandexLink({email:result.email,verify:true,sendCode:true});
      }
      async function complete(active){
        if(!provedSession?.access_token)throw Error("Missing proof");
        const currentSession=(await auth.getSession()).data.session;
        if(!active()||!currentSession?.access_token||currentSession.user?.id!==provedSession.user?.id)throw Object.assign(Error("Stale proof"),{code:"PROOF_REQUIRED"});
        const result=await yandexLinkRequest("complete",{},currentSession.access_token);
        if(result.linked!==true)throw Error("Link failed");
        if(active()){
          resendAfter.delete(emailKey(email));
          Promise.resolve(updateSession(provedSession)).catch(()=>{});
          closeModal();
        }
      }
      form.onsubmit=event=>{
        event.preventDefault();userInteracted=true;
        if(!verify)return run(active=>prepare(emailInput.value.trim(),active),"Не удалось начать подтверждение. Попробуйте ещё раз.");
        return run(async active=>{
          report("Проверяем код…");
          if(!provedSession){
            const token=otp.value.trim();if(!/^[0-9]{6,10}$/.test(token))throw Object.assign(Error("Invalid code"),{code:"otp_expired"});
            const {data,error}=await auth.verifyOtp({email,token,type:"email"});if(error)throw error;
            if(!data?.session||data.session.user?.email?.toLowerCase()!==email.toLowerCase())throw Error("Invalid proof");
            if(!active())return;
            provedSession=data.session;otp.disabled=true;submit.textContent="Завершить привязку";
          }
          await complete(active);
        },"Не удалось завершить привязку. Попробуйте ещё раз.");
      };
      if(resend){
        refreshResend();resend.onclick=()=>{if(nextResend(email)>Date.now()||provedSession)return;userInteracted=true;return run(active=>prepare(email,active),"Не удалось отправить код. Попробуйте ещё раз позже.");};
        otp.focus?.();
      }
      document.getElementById("yandexLinkSkip").onclick=()=>run(async active=>{
        const result=await yandexLinkRequest("skip",{});if(!active()||!result.token_hash)throw Error("Invalid handoff");
        const {data,error}=await auth.verifyOtp({type:"email",token_hash:result.token_hash});if(error||!data?.session)throw Error("Invalid handoff");
        if(active()){Promise.resolve(updateSession(data.session)).catch(()=>{});closeModal();}
      },"Не удалось войти через Яндекс ID. Попробуйте ещё раз.");
      // Only a successful explicit prepare action opens the OTP form with sendCode=true.
      if(sendCode&&verify){
        postponeResend(email);refreshResend();report(waitingForCode);
        void (async()=>{
          let timer;
          try{
            const result=await Promise.race([auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:callbackUrl()}}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Timed out")),25000);})]);
            if(result.error)throw result.error;
            if(isCurrent()&&!userInteracted)report("Введите код из письма для привязки Яндекс ID.");
          }catch(error){if(isCurrent()&&!userInteracted)report(errors[error.code]||delayedSignup,!!error.code);}
          finally{clearTimeout(timer);}
        })();
      }
    }

    async function init() {
      const url = new URL(location.href);
      const socialResult = url.searchParams.get("social");
      const yandexLinkPending=socialResult==="link"&&socialEnabled;
      if (socialResult && socialBase) {
        url.searchParams.delete("social");
        history.replaceState(null, "", url);
        try {
          if(yandexLinkPending) { /* restored after the existing Supabase session is initialized */ }
          else if (socialResult !== "finish") throw Error();
          else {
          const response = await fetch(socialBase + "/finish", {
            method: "POST", credentials: "include", signal: AbortSignal.timeout(10000),
          });
          if (!response.ok) throw Error();
          const { token_hash } = await response.json();
          const { data, error } = await auth.verifyOtp({ type: "email", token_hash });
          if (error || !data.session) throw Error();
          }
        } catch {
          show("sign-in", "Вход отменён или время ожидания истекло. Попробуйте ещё раз.");
        }
      }
      await providersReady;
      const recovery = url.searchParams.get("auth") === "recovery";
      const hasCallbackError = url.searchParams.has("error") || new URLSearchParams(url.hash.slice(1)).has("error");
      auth.onAuthStateChange((event, nextSession) => {
        setTimeout(() => {
          Promise.resolve(updateSession(nextSession)).catch(() => {});
          if (event === "PASSWORD_RECOVERY") show("recovery");
        }, 0);
      });
      const { data } = await auth.getSession();
      await updateSession(data.session);
      if(yandexLinkPending)showYandexLink();
      if (recovery && data.session && !hasCallbackError) show("recovery");
      if (hasCallbackError || (recovery && !data.session)) show("sign-in", "Ссылка истекла или вход был отменён.");
      if (recovery || hasCallbackError) {
        for (const key of ["auth", "code", "error", "error_code", "error_description"]) url.searchParams.delete(key);
        url.hash = "";
        history.replaceState(null, "", url);
      }
    }

    async function signOut() {
      if (session) {
        const { error } = await auth.signOut({ scope: "local" });
        if (error) throw error;
      }
      await updateSession(null);
      platformSignOut();
    }

    return { init, show, signOut };
  };
})();
