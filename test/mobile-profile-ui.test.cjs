const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.join(__dirname,"..");
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const glass=fs.readFileSync(path.join(root,"assets/glass.css"),"utf8");
const dictionary=fs.readFileSync(path.join(root,"i18n.js"),"utf8");

test("mobile profile shortcut opens normal guest sign-in or the existing profile, bottom navigation remains available",()=>{
  const fn=html.match(/function openMobileProfile\(\)\{[^}]+\}/)?.[0];assert.ok(fn);
  const header=html.match(/<header class="topbar">[\s\S]*?<\/header>/)?.[0];assert.ok(header);
  assert.ok(header.indexOf('id="languageSelect"')<header.indexOf('id="mobileProfileButton"'));
  assert.match(header,/id="mobileProfileButton" type="button" aria-label="Профиль"[^>]*><i data-lucide="user-round"/);
  assert.match(html,/mobileProfileButton"\)\.onclick=openMobileProfile/);
  for(const [tg,auth,expected] of [[false,false,'sign-in'],[false,true,'profile'],[true,true,'profile']]){
    const events=[];const ctx=vm.createContext({tg,hasAuth:()=>auth,navigate:view=>events.push(view),websiteAuth:{show:()=>events.push('sign-in')}});
    vm.runInContext(fn+';openMobileProfile()',ctx);assert.deepEqual(events,[expected]);
  }
  const nav=html.match(/<nav class="mobile-nav">[\s\S]*?<\/nav>/)?.[0];
  assert.deepEqual([...nav.matchAll(/data-route="([^"]+)"/g)].map(m=>m[1]),['home','templates','create','history','profile']);
});
test("profile and public footer expose consent settings while desktop keeps existing header",()=>{
  const profile=html.match(/<section class="view" data-view="profile">[\s\S]*?<section class="view" data-view="wallet">/)?.[0];
  const footer=html.match(/<footer class="privacy-footer"[\s\S]*?<\/footer>/)?.[0];
  assert.match(profile,/data-vk-consent-settings hidden/);assert.match(footer,/data-vk-consent-settings hidden/);assert.match(footer,/href="\/policy.html"/);
  assert.match(glass,/\.topbar>\.mobile-profile\{display:none\}/);
  assert.match(glass,/@media\(max-width:860px\)\{\s*\.topbar>\.mobile-profile\{display:grid/);
  assert.match(glass,/\.topbar>\.topbar-auth\{display:none!important\}/);
  for (const phrase of ['Настройки аналитики','Политика конфиденциальности','Конфиденциальность']) assert.equal(dictionary.split('\n').find(line=>line.startsWith(phrase+'|')).split('|').length,3);
});
test("320px header has a bounded width budget and the mobile consent panel clears bottom nav",()=>{
  const compact=glass.slice(glass.lastIndexOf('@media(max-width:380px)'));
  const px=(selector,prop)=>{const re=new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\{[^}]*'+prop+':(?:min\\(20vw,)?(\\d+)px');return Number(compact.match(re)?.[1]);};
  // 320px minus the existing 10px left/right header offsets = 300px. Including the optional fullscreen control, five items and four 5px gaps fit.
  const sizes=[px('.topbar>.mobile-brand .brand-logo','max-width'),px('.topbar>.mobile-balance','max-width'),px('.topbar>.language-control select','width'),px('.topbar>.mobile-profile','width'),px('.topbar>.fullscreen-toggle','width')];
  assert.ok(sizes.every(Number.isFinite));assert.ok(sizes.reduce((a,b)=>a+b,0)+20<=300);
  assert.match(html,/\.vk-consent\{left:10px;right:10px;bottom:calc\(var\(--mobile-nav\) \+ 22px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(html,/max-height:calc\(100dvh - var\(--mobile-nav\) - 40px - env\(safe-area-inset-bottom\)\)/);
  assert.match(html,/overflow-y:auto;overscroll-behavior:contain/);
});
