(function () {
  // Limit only the email confirmation HTTP calls. Other Auth, Storage and API requests keep their existing behavior.
  window.redaktopWebsiteAuthFetch = async function (input, init = {}) {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url, location.origin);
    if (!/\/auth\/v1\/(signup|verify|resend)$/.test(url.pathname)) return fetch(input, init);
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
    const resendAfter = new Map();
    const signupAttempts = new Map();
    let resendTimer;
    const emailKey = value => value.trim().toLowerCase();
    const nextResend = email => resendAfter.get(emailKey(email)) || 0;
    function postponeResend(email) {
      resendAfter.set(emailKey(email), Date.now() + resendDelayMs);
      // Only a short in-memory cooldown; the Auth server applies the real rate limits.
      for (const [key, until] of resendAfter) if (until <= Date.now()) resendAfter.delete(key);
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
    const codeSent = "Введите код из письма. Если вы уже зарегистрированы, войдите с паролем.";
    async function sendSignup(credentials, attempt) {
      const key = emailKey(credentials.email);
      let timer;
      function finish(message, isError = false, retrySignup = false) {
        if (signupAttempts.get(key) !== attempt) return;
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
          if (errors[code]) finish(errors[code], true, correctable);
          else if (result.error.name === "AuthRetryableFetchError" || !code) finish(delayedSignup);
          else finish("Не удалось отправить код. Проверьте данные и попробуйте ещё раз.", true, true);
          return;
        }
        // With email confirmation enabled, signUp does not authenticate. Only a verified code may open an account.
        finish(codeSent);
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
      if (existing && nextResend(credentials.email) > Date.now()) {
        show("confirm", existing.message, credentials.email, existing);
        return;
      }
      const attempt = { message: waitingForCode, isError: false, sending: true, notify: null };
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
            ${confirming ? '<label><span>Код из письма</span><input class="input" type="text" name="otp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" minlength="6" maxlength="10" required></label>' : ""}
            ${needsPassword ? `<label><span>${mode === "recovery" ? "Новый пароль" : "Пароль"}</span><input class="input" type="password" name="password" autocomplete="${mode === "sign-in" ? "current-password" : "new-password"}" ${mode === "sign-in" ? "" : 'minlength="8"'} required></label>` : ""}
            ${mode === "sign-up" ? '<label><span>Подтвердите пароль</span><input class="input" type="password" name="passwordConfirmation" autocomplete="new-password" minlength="8" aria-describedby="websiteAuthMessage" required></label>' : ""}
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
        if (isCurrent() && !busy && !userInteracted) report(signupAttempt.message, signupAttempt.isError);
      };
      const resendButton = form.querySelector("#websiteResendCode");
      function refreshResend() {
        if (!resendButton || !isCurrent()) return;
        clearTimeout(resendTimer);
        const wait = nextResend(email) - Date.now();
        resendButton.disabled = busy || wait > 0;
        resendButton.textContent = wait > 0 ? "Повторная отправка через минуту" : "Отправить код повторно";
        if (wait > 0) resendTimer = setTimeout(refreshResend, wait);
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
              ? "Код неверный или истёк. Проверьте код или запросите новый."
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
            const { error } = await auth.resend({ type: "signup", email, options: { emailRedirectTo: callbackUrl() } });
            if (error) throw error;
            if (active()) report("Если почта ещё не подтверждена, мы отправили новый код.");
          }, "Не удалось отправить код. Проверьте подключение и попробуйте ещё раз.", { pending: "Отправляем код…", timeoutMs: 25_000 });
        };
        form.elements.namedItem("otp")?.focus();
      }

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

    async function init() {
      const url = new URL(location.href);
      const socialResult = url.searchParams.get("social");
      if (socialResult && socialBase) {
        url.searchParams.delete("social");
        history.replaceState(null, "", url);
        try {
          if (socialResult !== "finish") throw Error();
          const response = await fetch(socialBase + "/finish", {
            method: "POST", credentials: "include", signal: AbortSignal.timeout(10000),
          });
          if (!response.ok) throw Error();
          const { token_hash } = await response.json();
          const { data, error } = await auth.verifyOtp({ type: "email", token_hash });
          if (error || !data.session) throw Error();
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
