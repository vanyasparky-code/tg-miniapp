const test=require("node:test");
const assert=require("node:assert/strict");
const {createTracker,safeAddress,safeReferrer,ID}=require("../vk-analytics.js");
const payment="12345678-9abc-4def-8123-123456789abc";
function fixture({href="https://redaktop.pro/?template=gift_under_tree&rb_clickid=click_ABC",telegram=false,auth=true,values=new Map()}={}) {
  const listeners={}, scripts=[];
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const element=()=>({children:[],hidden:false,attrs:{},events:{},focused:0,append(...children){this.children.push(...children)},appendChild(child){this.children.push(child);if(child.src)scripts.push(child)},setAttribute(k,v){this.attrs[k]=v},addEventListener(k,fn){this.events[k]=fn},focus(){this.focused++}});
  const settings=[element(),element()];settings.forEach(e=>e.hidden=true);
  const doc={referrer:"https://source.example/path?secret=hidden#token",documentElement:{lang:"ru"},head:element(),body:element(),createElement:element,hidden:false,querySelectorAll:selector=>selector==="[data-vk-consent-settings]"?settings:[],addEventListener:(k,fn)=>listeners[k]=fn};
  let reloads=0, status="pending", requests=[];
  const win={location:{href,reload(){reloads++}},navigator:{locks:{request:async(_,fn)=>fn()}},addEventListener:(k,fn)=>listeners[k]=fn,setInterval(){}};
  const tracker=createTracker({win,doc,storage,telegram,isAuthenticated:()=>auth,apiRequest:async(path,options)=>{requests.push([path,options]);return {status};},now:()=>1700000000000});
  tracker.init();
  const container=()=>doc.body.children[0],panel=()=>container()?.children[0],actions=()=>panel().children[3].children;
  return {tracker,win,doc,storage,scripts,requests,settings,container,panel,actions,accept:()=>actions()[0].onclick(),decline:()=>actions()[1].onclick(),close:()=>actions()[2].onclick(),open:i=>settings[i].events.click(),storageEvent:()=>listeners.storage({key:"redaktop_vk_analytics_v1"}),setStatus:s=>status=s,reloads:()=>reloads};
}
test("allowlisted page URL and referrer never include auth token, arbitrary query or referrer path",()=>{
  assert.equal(safeAddress("https://redaktop.pro/?template=gift_under_tree&utm_content=some_value&rb_clickid=click123"),"https://redaktop.pro/?template=gift_under_tree&rb_clickid=click123");
  assert.equal(safeAddress("https://redaktop.pro/?code=secret"),null);
  assert.equal(safeAddress("https://redaktop.pro/#tg_session=secret"),null);
  assert.equal(safeAddress("https://redaktop.pro/?template=private-user"),null);
  assert.equal(safeAddress("https://example.invalid/"),null);
  assert.equal(safeAddress("https://redaktop.pro.evil.example/"),null);
  assert.equal(safeReferrer("https://redaktop.pro/auth?secret=private#token"),"https://redaktop.pro/");
});
test("no analytics before permission or before completed auth; starts exactly once after consent",()=>{
  const f=fixture();
  assert.equal(f.scripts.length,0); assert.equal(f.win._tmr,undefined);
  f.accept(); assert.equal(f.scripts.length,0);
  f.tracker.markReady();f.tracker.markReady();
  assert.equal(f.scripts.length,1);
  assert.deepEqual(f.win._tmr,[{id:ID,type:"pageView",start:1700000000000,url:"https://redaktop.pro/?template=gift_under_tree&rb_clickid=click_ABC",referrer:"https://source.example/"}]);
});
test("explicit decline, mini-app and remaining auth callback must not initialize VK",()=>{
  const f=fixture();f.decline();f.tracker.markReady();assert.equal(f.scripts.length,0);
  const tg=fixture({telegram:true});tg.tracker.markReady();assert.equal(tg.scripts.length,0);
  const cb=fixture({href:"https://redaktop.pro/?code=REDACTED"});cb.accept();cb.tracker.markReady();assert.equal(cb.scripts.length,0);
  cb.win.location.href="https://redaktop.pro/";cb.tracker.markReady();assert.equal(cb.scripts.length,1);
});
test("only consented registration and confirmed, server-reported paid checkout produce goals once", async()=>{
  const f=fixture(); f.tracker.markReady(); f.tracker.recordRegistration();f.tracker.recordCheckout(payment);
  assert.equal(f.win._tmr,undefined);
  f.accept();f.tracker.recordRegistration(); await new Promise(r=>setImmediate(r));
  assert.equal(f.win._tmr.filter(e=>e.goal==="registration").length,1);
  f.tracker.recordCheckout(payment);await f.tracker.poll();
  assert.equal(f.win._tmr.filter(e=>e.goal==="purchase").length,0);
  f.setStatus("paid");await f.tracker.poll();await f.tracker.poll();
  assert.equal(f.win._tmr.filter(e=>e.goal==="purchase").length,1);
  for(const e of f.win._tmr.filter(e=>e.goal)){
    assert.deepEqual(Object.keys(e).sort(),["goal","id","referrer","type","url"]);
    assert.ok(!JSON.stringify(e).includes(payment));
  }
  assert.equal(f.requests[0][0],"/api/analytics/payment-status");
  assert.equal(f.requests[0][1].body.payment_id,payment);
  f.decline();assert.equal(f.reloads(),1);
  f.tracker.recordCheckout(payment);f.tracker.recordRegistration();await f.tracker.poll();
  assert.equal(f.win._tmr.filter(e=>e.goal).length,2);
});
test("cancelled or inaccessible payments cannot generate a purchase",async()=>{
  for(const status of ["failed","cancelled","unavailable"]){
    const f=fixture();f.accept();f.tracker.markReady();await new Promise(r=>setImmediate(r));
    f.tracker.recordCheckout(payment);f.setStatus(status);await f.tracker.poll();f.setStatus("paid");await f.tracker.poll();
    assert.equal(f.win._tmr.filter(e=>e.goal==="purchase").length,0);
  }
});

test("generation_success is queued only after a consented, server-claimed video",async()=>{
  const f=fixture();f.tracker.markReady();
  f.tracker.recordGeneration(payment);await f.tracker.poll();
  assert.equal(f.requests.length,0);
  f.accept();await new Promise(r=>setImmediate(r));
  f.tracker.recordGeneration(payment);await new Promise(r=>setImmediate(r));
  assert.deepEqual(f.requests.at(-1),["/api/analytics/generation-success",{method:"POST",body:{order_id:payment}}]);
  assert.equal(f.win._tmr.filter(e=>e.goal==="generation_success").length,0);
  f.win.location.href="https://redaktop.pro/";
  f.setStatus("ready");
  await f.tracker.poll();await f.tracker.poll();
  const events=f.win._tmr.filter(e=>e.goal==="generation_success");
  assert.equal(events.length,1);
  assert.match(events[0].url,/rb_clickid=click_ABC/);
  assert.ok(!JSON.stringify(events).includes(payment));
});

test("pending checkout survives clean reload and auth restoration; one paid event only across reloads",async()=>{
  const values=new Map();
  const id="12345678-9abc-4def-8123-123456789abc";
  const first=fixture({values});first.accept();first.tracker.markReady();first.tracker.recordCheckout(id);
  const callback=fixture({values,href:"https://redaktop.pro/?code=REDACTED",auth:true});callback.tracker.markReady();assert.equal(callback.scripts.length,0);
  assert.equal(callback.requests.length,0);
  callback.setStatus("paid");callback.win.location.href="https://redaktop.pro/";callback.tracker.markReady();await new Promise(r=>setImmediate(r));
  assert.equal(callback.win._tmr.filter(e=>e.goal==="purchase").length,1);
  const reload=fixture({values,auth:true});reload.setStatus("paid");reload.tracker.markReady();await new Promise(r=>setImmediate(r));
  assert.equal(reload.win._tmr.filter(e=>e.goal==="purchase").length,0);
  assert.equal(reload.requests.length,0);
});


test("consent decision hides entire floating region; guests can reopen from public footer/profile and withdraw",()=>{
  const f=fixture({auth:false});
  assert.equal(f.container().hidden,false);assert.equal(f.panel().hidden,false);
  assert.equal(f.container().children.length,1,"consent panel only, no floating settings button");
  assert.ok(f.settings.every(link=>!link.hidden&&link.attrs['aria-controls']===f.panel().id));
  f.accept();f.tracker.markReady();assert.equal(f.container().hidden,true);assert.equal(f.panel().hidden,true);
  assert.ok(f.settings.every(link=>!link.hidden&&link.attrs['aria-expanded']==='false'));
  f.open(0);assert.equal(f.panel().hidden,false);assert.equal(f.panel().focused,1);assert.equal(f.settings[0].attrs['aria-expanded'],'true');
  assert.equal(f.actions()[0].hidden,true,"accepted user has withdraw option rather than duplicate accept");
  f.close();assert.equal(f.container().hidden,true);assert.equal(f.settings[0].focused,1);
  f.open(1);f.decline();assert.equal(f.storage.getItem('redaktop_vk_analytics_v1'),'no');assert.equal(f.reloads(),1);assert.equal(f.container().hidden,true);assert.equal(f.settings[1].focused,1);
});
test("saved yes/no decisions have no floating region on load; either preference can be changed explicitly without auth",()=>{
  const key='redaktop_vk_analytics_v1';
  for(const decision of ['yes','no']){
    const f=fixture({auth:false,values:new Map([[key,decision]])});f.tracker.markReady();
    assert.equal(f.container().hidden,true);assert.ok(f.settings.every(link=>!link.hidden));
    assert.equal(f.scripts.length,decision==='yes'?1:0);
    f.open(1);assert.equal(f.container().hidden,false);
    if(decision==='yes')f.decline();else f.accept();
    assert.equal(f.storage.getItem(key),decision==='yes'?'no':'yes');assert.equal(f.container().hidden,true);
  }
  const tg=fixture({telegram:true});assert.equal(tg.container(),undefined);assert.ok(tg.settings.every(link=>link.hidden));
});
test("initial decline hides prompt and cross-tab decision closes non-explicit prompt without starting tracking",()=>{
  const f=fixture();f.decline();f.tracker.markReady();assert.equal(f.container().hidden,true);assert.equal(f.scripts.length,0);
  const crossTab=fixture();crossTab.storage.setItem('redaktop_vk_analytics_v1','no');crossTab.storageEvent();crossTab.tracker.markReady();assert.equal(crossTab.container().hidden,true);assert.equal(crossTab.scripts.length,0);
});

 test("consented Santa greeting landing is tracked without passing child name or message",async()=>{const f=fixture({href:"https://redaktop.pro/?template=ded_moroz_greeting&rb_clickid=click123&utm_campaign=ny"});f.accept();f.tracker.markReady();f.tracker.recordCheckout(payment);f.setStatus("paid");await f.tracker.poll();assert.ok(f.win._tmr.some(x=>x.type==="pageView"));assert.ok(f.win._tmr.some(x=>x.goal==="purchase"));for(const row of f.win._tmr)assert.equal(row.url,"https://redaktop.pro/?template=ded_moroz_greeting&rb_clickid=click123"); assert.equal(safeAddress("https://redaktop.pro/?template=ded_moroz_greeting&child_name=private"),null)});
