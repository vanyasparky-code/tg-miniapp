const test=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const {verifyStatusResponse,lookupPaidTokenPayment,createTokenPaymentReconciler}=require("../robokassa-reconcile.cjs");
const payment={id:"test-payment",robokassa_inv_id:"170000000000000001",amount_rub:"25.00",tokens:10,status:"pending"};
const xml=(code="100",amount="25.000000",currency="RUR",id=payment.id,type="tokens")=>`<?xml version="1.0" encoding="utf-8"?>
<OperationStateResponse xmlns="http://merchant.roboxchange.com/WebService/">
<Result><Code>0</Code></Result><State><Code>${code}</Code></State>
<Info><OutCurrLabel>${currency}</OutCurrLabel><OutSum>${amount}</OutSum><IncAccount>private</IncAccount></Info>
<UserFields><Field><Name>Shp_paymentId</Name><Value>${id}</Value></Field><Field><Name>Shp_paymentType</Name><Value>${type}</Value></Field></UserFields></OperationStateResponse>`;
test("completed exact invoice, amount and id are accepted; sensitive data is discarded",()=>{
  const result=verifyStatusResponse(xml(),payment);
  assert.deepEqual(result,{source:"robokassa_opstateext",state_code:100,OutSum:"25.000000",InvId:payment.robokassa_inv_id,Shp_paymentId:payment.id,Shp_paymentType:"tokens"});
  assert.ok(!JSON.stringify(result).includes("private"));
  assert.deepEqual(verifyStatusResponse(xml().replaceAll("Shp_",""),payment),result);
  assert.deepEqual(verifyStatusResponse(xml("100","25.000000","BNR"),payment),result);
  assert.deepEqual(verifyStatusResponse(xml().replaceAll("UserFields","UserField"),payment),result);
  const cdata=xml().replace(/<(Name|Value)>([^<]+)<\/\1>/g,(_,tag,value)=>"<"+tag+"><![CDATA["+value+"]]></"+tag+">");
  assert.deepEqual(verifyStatusResponse(cdata,payment),result);
  assert.deepEqual(verifyStatusResponse(xml().replace("</UserFields>","<Field><Name>optional</Name><Value></Value></Field></UserFields>"),payment),result);
});
test("no unpaid/held/in progress/refunded/cancelled or not found payment can credit",()=>{
  for(const s of ["5","10","20","50","60","80"])assert.equal(verifyStatusResponse(xml(s),payment),null);
  assert.equal(verifyStatusResponse('<OperationStateResponse><Result><Code>3</Code></Result></OperationStateResponse>',payment),null);
  assert.throws(()=>verifyStatusResponse(xml().replace("<Code>0</Code>","<Code>1</Code>"),payment));
});
test("mismatched payment, amount, currency, missing and duplicated fields fail closed",()=>{
  for(const doc of [xml("100","24.99"),xml("100","25.001"),xml("100","25","USD"),xml("100","25","RUR","wrong"),xml("100","25","RUR",payment.id,"order"),
    xml().replace(/<UserFields>[\s\S]*?<\/UserFields>/,""),xml().replace("</Info>","<OutSum>25</OutSum></Info>"),xml().replace("</UserFields>","<Field><Name>Shp_paymentId</Name><Value>wrong</Value></Field></UserFields>"),"<!DOCTYPE x>"+xml(),"not xml"])assert.throws(()=>verifyStatusResponse(doc,payment));
});
test("status request uses exact long invoice id and signs with password2; test mode is not queried",async()=>{
  const config={merchantLogin:"test-merchant",password2:"test-only",hashAlgorithm:"md5",isTest:false};
  let calls=0;
  const mock=async (url,options)=>{
    calls++;
    assert.equal(url.origin,"https://auth.robokassa.ru");
    assert.equal(url.pathname,"/Merchant/WebService/Service.asmx/OpStateExt");
    assert.equal(url.searchParams.get("InvoiceID"),payment.robokassa_inv_id);
    assert.equal(url.searchParams.get("Signature"),crypto.createHash("md5").update("test-merchant:"+payment.robokassa_inv_id+":test-only").digest("hex"));
    assert.equal(options.redirect,"error");
    return new Response(xml());
  };
  assert.ok(await lookupPaidTokenPayment(payment,config,mock));
  assert.equal(await lookupPaidTokenPayment(payment,{...config,isTest:true},mock),null);
  assert.equal(await lookupPaidTokenPayment({...payment,status:"paid"},config,mock),null);
  assert.equal(calls,1);
});
test("reconciliation respects grace, retry delay and paid status, and invokes credit only with proof",async()=>{
  let t=Date.parse("2026-12-23T20:00:00Z");
  const p={...payment,created_at:new Date(t-120000).toISOString()};
  const fresh={...p,id:"fresh",created_at:new Date(t-1000).toISOString()};
  const completed={...p,id:"paid",status:"paid"};
  let checked=0,credits=0,verified=false;
  const run=createTokenPaymentReconciler({now:()=>t,isTest:()=>false,listPending:async()=>[p,fresh,completed],
    lookup:async row=>{checked++;return row.id===p.id&&verified?{source:"robokassa_opstateext"}:null;},
    complete:async(row,proof)=>{assert.equal(row.id,p.id);assert.equal(proof.source,"robokassa_opstateext");credits++;p.status="paid";}});
  await run();assert.equal(checked,1);assert.equal(credits,0);
  await run();assert.equal(checked,1);
  verified=true;t+=60000;await run();assert.equal(credits,1);
  t+=60000;await run();assert.equal(credits,1);
});
test("overlapping runs are suppressed and lookup failures do not credit",async()=>{
  let releases,called=0;
  const t=Date.now();
  const run=createTokenPaymentReconciler({now:()=>t,isTest:()=>false,listPending:async()=>[ {...payment,created_at:new Date(t-120000).toISOString()} ],
    lookup:()=>new Promise((resolve,reject)=>{called++;releases=()=>reject(Error("network"));}),complete:async()=>assert.fail("must not credit")});
  const first=run();await new Promise(r=>setImmediate(r));await run();assert.equal(called,1);releases();await first;
});
