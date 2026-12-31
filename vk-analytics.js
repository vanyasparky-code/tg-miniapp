/* Optional, consented VK analytics. No account IDs, payment IDs, values or credentials go to VK. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RedaktopVK = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  const ID = "3831727";
  const CONSENT = "redaktop_vk_analytics_v1";
  const PENDING = "redaktop_vk_pending_payments_v1";
  const GENERATIONS = "redaktop_vk_pending_generations_v1";
  const REG = "redaktop_vk_registration_v1";
  const TTL = 48 * 60 * 60 * 1000;
  const HOSTS = new Set(["redaktop.pro", "www.redaktop.pro"]);
  const TEMPLATES = new Set(["gift_under_tree","ded_moroz_greeting","putin_greeting","dance_with_dog","rap_in_car","zombie_drama","rap_in_studio","popstar","tektonik"]);
  const safeToken = /^[A-Za-z0-9._~-]{1,256}$/;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const strings = {
    ru: ["Аналитические cookie", "Разрешить аналитику VK для оценки рекламы? Она учитывает посещения, регистрацию, успешные генерации и подтверждённые покупки. Отказ не ограничивает сервис.", "Разрешить", "Отказаться", "Настройки аналитики", "Политика конфиденциальности", "Отключить аналитику (страница обновится)", "Закрыть"],
    en: ["Analytics cookies", "Allow VK analytics to measure advertising? It counts visits, registrations, completed generations and confirmed purchases. Declining does not limit the service.", "Allow", "Decline", "Analytics settings", "Privacy policy", "Disable analytics (reload page)", "Close"],
    es: ["Cookies de análisis", "¿Permitir el análisis de VK para medir la publicidad? Registra visitas, registros, generaciones completadas y compras confirmadas. Rechazar no limita el servicio.", "Permitir", "Rechazar", "Ajustes de análisis", "Política de privacidad", "Desactivar análisis (recargar página)", "Cerrar"]
  };
  function safeAddress(href) {
    try {
      const current = new URL(href);
      if (current.protocol !== "https:" || !HOSTS.has(current.hostname) || current.port || current.username || current.password || current.hash || !["/", "/index.html"].includes(current.pathname)) return null;
      const clean = new URL("/", current.origin);
      for (const [k,v] of current.searchParams) {
        if (k === "template" || k === "startapp") {
          if (!TEMPLATES.has(v) && v !== "repeat") return null;
          if (TEMPLATES.has(v)) clean.searchParams.set("template",v);
        } else if (k === "rb_clickid") {
          if (!safeToken.test(v)) return null;
          clean.searchParams.set(k,v);
        } else if (/^utm_(source|medium|campaign|content|term|id)$/.test(k)) {
          if (!safeToken.test(v)) return null;
          // Attribution is carried by VK's own click ID; don't forward arbitrary UTM values.
        } else return null;
      }
      return clean.href;
    } catch { return null; }
  }
  function safeReferrer(value) {
    try { const ref = new URL(value); return /^https?:$/.test(ref.protocol) ? ref.origin + "/" : ""; }
    catch { return ""; }
  }
  function createTracker({ win, doc, storage, apiRequest, isAuthenticated, telegram = false, now = Date.now }) {
    let running = false, ready = false, started = false, polling = false, open = false;
    const enabled = !telegram && (() => { try { const u=new URL(win.location.href); return u.protocol==="https:"&&HOSTS.has(u.hostname)&&!u.port; } catch{return false;} })();
    const get = k => { try { return storage.getItem(k); } catch { return null; } };
    const put = (k,v) => { try { storage.setItem(k,v); return true; } catch { return false; } };
    const del = k => { try { storage.removeItem(k); } catch {} };
    const consent = () => get(CONSENT) === "yes";
    const pending = () => { try { const obj=JSON.parse(get(PENDING)||"{}"); return Object.fromEntries(Object.entries(obj).filter(([id,time])=>uuid.test(id)&&Number.isFinite(time)&&now()-time>=0&&now()-time<=TTL)); } catch { return {}; } };
    const savePending = obj => put(PENDING,JSON.stringify(obj));
    function send(goal, attribution=win.location.href) {
      if (!enabled || !ready || !consent() || !started || !["registration","purchase","generation_success"].includes(goal)) return false;
      const url = safeAddress(attribution);
      if (!url) return false;
      win._tmr.push({id:ID,type:"reachGoal",goal,url,referrer:safeReferrer(doc.referrer)});
      return true;
    }
    function start() {
      if (!enabled || !ready || !consent() || started) return;
      const url = safeAddress(win.location.href);
      if (!url) return;
      win._tmr = win._tmr || [];
      win._tmr.push({id:ID,type:"pageView",start:now(),url,referrer:safeReferrer(doc.referrer)});
      const script = doc.createElement("script");
      script.async = true; script.id = "redaktop-vk-pixel"; script.src = "https://top-fwz1.mail.ru/js/code.js";
      script.referrerPolicy = "no-referrer";
      (doc.head || doc.documentElement).appendChild(script);
      started = true;
    }
    async function locked(action) {
      if (win.navigator?.locks?.request) return win.navigator.locks.request("redaktop-vk-goal-claim", action);
      return action();
    }
    function recordRegistration() {
      if (enabled && consent()) { put(REG,String(now())); flushRegistration(); }
    }
    function flushRegistration() {
      if (!enabled || !ready || !consent() || !started || !safeAddress(win.location.href)) return;
      void locked(() => {
        const stamp = Number(get(REG));
        if (!stamp || now()-stamp<0 || now()-stamp>TTL) { del(REG); return; }
        if (!consent()) return;
        // Claim before queueing, to avoid repeated emissions across reloads.
        del(REG);
        if (get(REG)===null) send("registration");
      }).catch(()=>{});
    }
    function recordCheckout(id) {
      if (!enabled || !consent() || !uuid.test(String(id||""))) return;
      const entries=pending(); entries[id]=now(); savePending(entries);
    }
    const pendingGenerations=() => {
      try{
        const entries=JSON.parse(get(GENERATIONS)||"{}");
        return Object.fromEntries(Object.entries(entries).filter(([id,value])=>
          uuid.test(id)&&Number.isFinite(value?.time)&&now()-value.time>=0&&now()-value.time<=TTL&&safeAddress(value.url)));
      }catch{return {};}
    };
    function recordGeneration(id) {
      if(!enabled||!consent()||!uuid.test(String(id||"")))return;
      const url=safeAddress(win.location.href);
      if(!url)return;
      const entries=pendingGenerations();
      if(!Object.hasOwn(entries,id))entries[id]={time:now(),url};
      put(GENERATIONS,JSON.stringify(entries));
      void poll();
    }
    async function pollGenerations(){
      const entries=pendingGenerations();
      for(const id of Object.keys(entries).slice(0,20)){
        if(!consent()||!isAuthenticated()||!safeAddress(win.location.href))return;
        let result;
        try{result=await apiRequest("/api/analytics/generation-success",{method:"POST",body:{order_id:id}});}
        catch{continue;}
        if(!["ready","claimed","unavailable"].includes(result?.status))continue;
        await locked(()=>{
          if(!consent()||!safeAddress(win.location.href))return;
          const current=pendingGenerations();
          delete current[id];
          put(GENERATIONS,JSON.stringify(current));
          // The database claims an order atomically, even across browsers.
          if(result.status==="ready")send("generation_success",entries[id].url);
        });
      }
    }
    async function poll() {
      if (!enabled || !ready || !consent() || !started || !safeAddress(win.location.href) || !isAuthenticated() || polling || doc.hidden) return;
      polling=true;
      try {
        const entries=pending();
        savePending(entries);
        for (const id of Object.keys(entries).slice(0,20)) {
          if (!consent() || !isAuthenticated()) break;
          let result;
          try { result=await apiRequest("/api/analytics/payment-status",{method:"POST",body:{payment_id:id}}); }
          catch { continue; }
          if (result?.status === "paid") {
            await locked(() => {
              const current=pending();
              if (!Object.hasOwn(current,id) || !consent() || !safeAddress(win.location.href)) return;
              delete current[id];
              if (savePending(current)) send("purchase");
            });
          } else if (["failed","cancelled","unavailable"].includes(result?.status)) {
            await locked(() => {const current=pending(); delete current[id]; savePending(current);});
          }
        }
        if(Object.keys(pendingGenerations()).length)await pollGenerations();
      } finally { polling=false; }
    }
    let container, panel, title, copy, accept, decline, policy, close, returnFocus;
    let settingsLinks = [], explicitOpen = false;
    const decided = () => ["yes","no"].includes(get(CONSENT));
    function hidePanel() {
      open=false;explicitOpen=false;render();
      const target=returnFocus;returnFocus=null;
      try{target?.focus?.({preventScroll:true});}catch{}
    }
    function openSettings(trigger) {
      if(!enabled)return;
      ui();if(!container)return;
      returnFocus=trigger||doc.activeElement;explicitOpen=true;open=true;render();panel.focus?.({preventScroll:true});
    }
    function ui() {
      if (!enabled || container) return;
      container=doc.createElement("aside"); container.className="vk-consent";
      panel=doc.createElement("section"); panel.className="vk-consent-panel";panel.id="redaktopVkConsentPanel";panel.tabIndex=-1;panel.setAttribute("role","region");
      title=doc.createElement("strong"); copy=doc.createElement("p"); policy=doc.createElement("a"); policy.href="/policy.html"; policy.target="_blank"; policy.rel="noopener noreferrer";
      const actions=doc.createElement("div"); actions.className="vk-consent-actions";
      accept=doc.createElement("button"); accept.type="button"; accept.className="vk-consent-primary";
      decline=doc.createElement("button"); decline.type="button";
      close=doc.createElement("button"); close.type="button";
      actions.append(accept,decline,close); panel.append(title,copy,policy,actions); container.append(panel); doc.body.appendChild(container);
      settingsLinks=[...(doc.querySelectorAll?.("[data-vk-consent-settings]")||[])];
      for(const link of settingsLinks){link.hidden=false;link.setAttribute("aria-controls",panel.id);link.addEventListener?.("click",()=>openSettings(link));}
      open=!decided();
      close.onclick=hidePanel;
      panel.addEventListener?.("keydown",event=>{if(event.key==="Escape"&&decided()){event.preventDefault();event.stopPropagation();hidePanel();}});
      accept.onclick=()=>{ if (put(CONSENT,"yes")) { hidePanel();start();flushRegistration();void poll(); } };
      decline.onclick=()=>{ const wasStarted=started; del(PENDING);del(GENERATIONS);del(REG);if(!put(CONSENT,"no")){del(CONSENT);}hidePanel();if(wasStarted)win.location.reload(); };
      render();
    }
    function render() {
      if (!container) return;
      const t=strings[doc.documentElement.lang]||strings.en;
      title.textContent=t[0];copy.textContent=t[1];policy.textContent=t[5];accept.textContent=t[2]; decline.textContent=consent()?t[6]:t[3];close.textContent=t[7];
      container.hidden=!open;panel.hidden=!open;accept.hidden=consent();close.hidden=!decided();panel.setAttribute("aria-label",t[0]);
      for(const link of settingsLinks)link.setAttribute("aria-expanded",String(open));
    }
    function init() {
      if (!enabled || running) return;
      running=true;ui();
      win.addEventListener("storage",e=>{if(e.key===CONSENT){if(!consent()){del(PENDING);del(GENERATIONS);del(REG);if(started)win.location.reload();}else{start();flushRegistration();void poll();}if(!explicitOpen)open=!decided();render();}});
      doc.addEventListener("visibilitychange",()=>{ if(!doc.hidden){start();flushRegistration();void poll();} });
      win.setInterval(()=>{if(!doc.hidden)void poll();},30000);
    }
    function markReady(){ ready=true;start();flushRegistration();void poll(); }
    const isolate = fn => (...args) => { try { const result=fn(...args); if(result?.catch)return result.catch(()=>{}); return result; } catch {} };
    return {init:isolate(init),markReady:isolate(markReady),recordRegistration:isolate(recordRegistration),recordCheckout:isolate(recordCheckout),recordGeneration:isolate(recordGeneration),poll:isolate(poll),render:isolate(render),openSettings:isolate(openSettings)};
  }
  return {createTracker,safeAddress,safeReferrer,ID};
});
