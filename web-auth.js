(function () {
  window.createWebsiteAuth = function ({ auth, openModal, closeModal, onSession, platformSignOut, telegramSignIn, socialBase, loadProviders = async () => ({}) }) {
    let mode = "sign-in";
    let revision = 0;
    let session = null;
    let googleEnabled = false;
    const socialNames = { yandex: "Яндекс ID", vk: "VK ID" };
    const social = new Set();
    if (socialBase && location.origin === "https://redaktop.pro") {
      fetch(socialBase + "/providers", { signal: AbortSignal.timeout(6000) })
        .then(response => response.ok ? response.json() : [])
        .then(ids => {
          for (const id of Object.keys(socialNames)) {
            if (!Array.isArray(ids) || !ids.includes(id)) continue;
            social.add(id);
            const button = document.getElementById("social-" + id);
            if (button) button.hidden = false;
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

    function show(nextMode = "sign-in", message = "", email = "") {
      mode = nextMode;
      revision++;
      const needsEmail = mode !== "recovery";
      const needsPassword = mode !== "reset";
      const buttonText = mode === "reset" ? "Отправить ссылку" : mode === "recovery" ? "Сохранить пароль" : formTitle[mode];
      openModal({
        title: formTitle[mode],
        body: `
          <form id="websiteAuthForm" class="auth-form">
            ${needsEmail ? '<label><span>Электронная почта</span><input class="input" type="email" name="email" autocomplete="email" required></label>' : ""}
            ${needsPassword ? `<label><span>${mode === "recovery" ? "Новый пароль" : "Пароль"}</span><input class="input" type="password" name="password" autocomplete="${mode === "sign-in" ? "current-password" : "new-password"}" ${mode === "sign-in" ? "" : 'minlength="8"'} required></label>` : ""}
            <p class="auth-message" id="websiteAuthMessage" role="status" hidden></p>
            <button type="submit" class="button primary full">${buttonText}</button>
            ${mode === "sign-in" || mode === "sign-up" ? Object.entries(socialNames).map(([id, name]) =>
              `<button type="button" class="button secondary full" id="social-${id}" ${social.has(id) ? "" : "hidden"}>Продолжить с ${name}</button>`
            ).join("") : ""}
            ${mode === "sign-in" || mode === "sign-up" ? `<button type="button" class="button secondary full" id="websiteGoogleLogin" ${googleEnabled ? "" : "hidden"}><i data-lucide="globe"></i>Продолжить с Google</button>` : ""}
            <div class="auth-links">
              ${mode === "sign-in" ? '<button type="button" data-auth-mode="sign-up">Создать аккаунт</button><button type="button" data-auth-mode="reset">Забыли пароль?</button><button type="button" id="websiteTelegramLogin">Войти через Telegram</button>' : ""}
              ${mode === "sign-up" || mode === "reset" ? '<button type="button" data-auth-mode="sign-in">Вернуться ко входу</button>' : ""}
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
      report(message);
      const current = revision;
      const isCurrent = () => current === revision && form.isConnected && form.closest(".modal-backdrop")?.classList.contains("open");
      const run = async (action, fallback) => {
        const buttons = [...form.querySelectorAll("button")];
        buttons.forEach(button => { button.disabled = true; });
        report("");
        try {
          await action();
        } catch (error) {
          if (isCurrent()) report(errors[error.code] || fallback, true);
        } finally {
          buttons.forEach(button => { button.disabled = false; });
        }
      };

      form.querySelectorAll("[data-auth-mode]").forEach(button => {
        button.onclick = () => show(button.dataset.authMode, "", emailInput?.value || "");
      });
      form.querySelector("#websiteTelegramLogin")?.addEventListener("click", telegramSignIn);
      for (const id of Object.keys(socialNames)) {
        form.querySelector("#social-" + id)?.addEventListener("click", () => {
          if (social.has(id)) location.assign(socialBase + "/" + id + "/start");
        });
      }
      form.onsubmit = event => {
        event.preventDefault();
        const credentials = { email: emailInput?.value.trim(), password: form.elements.namedItem("password")?.value };
        run(async () => {
          let result;
          if (mode === "sign-in") result = await auth.signInWithPassword(credentials);
          if (mode === "sign-up") result = await auth.signUp({ ...credentials, options: { emailRedirectTo: callbackUrl() } });
          if (mode === "reset") result = await auth.resetPasswordForEmail(credentials.email, { redirectTo: callbackUrl(true) });
          if (mode === "recovery") result = await auth.updateUser({ password: credentials.password });
          if (result.error) throw result.error;
          if (!isCurrent()) return;
          if (mode === "reset") show("sign-in", "Если аккаунт существует, мы отправили ссылку на почту.", credentials.email);
          else if (mode === "sign-up" && !result.data.session) show("sign-in", "Подтвердите регистрацию по ссылке из письма.", credentials.email);
          else if (mode === "recovery") {
            const { error } = await auth.signOut({ scope: "local" });
            if (error) throw error;
            await updateSession(null);
            show("sign-in", "Пароль обновлён. Войдите с новым паролем.");
          } else {
            if (result.data?.session) await updateSession(result.data.session);
            closeModal();
          }
        }, "Не удалось выполнить запрос. Попробуйте ещё раз.");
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
