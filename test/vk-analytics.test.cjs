const test=require("node:test");
const assert=require("node:assert/strict");
const {createTracker,safeAddress,safeReferrer,ID}=require("../vk-analytics.js");
const payment="12345678-9abc-4def-8123-123456789abc";
function fixture({href="https://redaktop.pro/?template=gift_under_tree&rb_clickid=click_ABC",telegram=false,auth=true,values=new Map()}={}) {
  const listeners={}, scripts=[];
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const element=()=>({children:[],append(...children){this.children.push(...children)},appendChild(child){this.children.push(child);if(child.src)scripts.push(child)},setAttribute(){}});
  const doc={referrer:"https://source.example/path?secret=hidden#token",documentElement:{lang:"ru"},head:element(),body:element(),createElement:element,hidden:false,addEventListener:(k,fn)=>listeners[k]=fn};
  let reloads=0, status="pending", requests=[];
  const win={location:{href,reload(){reloads++}},navigator:{locks:{request:async(_,fn)=>fn()}},addEventListener:(k,fn)=>listeners[k]=fn,setInterval(){}};
  const tracker=createTracker({win,doc,storage,telegram,isAuthenticated:()=>auth,apiRequest:async(path,options)=>{requests.push([path,options]);return {status};},now:()=>1700000000000});
  tracker.init();
  const panel=()=>doc.body.children[0]?.children[1], actions=()=>panel().children[3].children;
  return {tracker,win,doc,storage,scripts,requests,accept:()=>actions()[0].onclick(),decline:()=>actions()[1].onclick(),setStatus:s=>status=s,reloads:()=>reloads};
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
