const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const santa=require("../santa-template.cjs");
const source=fs.readFileSync(path.join(__dirname,"../worker.js"),"utf8");

test("the order API uses the trial RPC only for eligible 5-second requests",async()=>{
  const user={id:"canonical",balance_tokens:0},calls=[];
  let used=false;
  const orderId="10000000-0000-4000-8000-000000000001";
  const context=vm.createContext({
    santa,holiday:{SLUG:"gift_under_tree"},crypto:{randomUUID:()=>orderId},
    isOrderUuid:value=>value===orderId,
    upsertPlatformUser:async()=>user,
    createHttpError:(message,status,code)=>Object.assign(Error(message),{status,code}),
    getTemplateRequiredPhotoCount:()=>0,
    getTemplateTokenPrice:(_template,_resolution,options)=>options.duration*10,
    supabase:{from:table=>table==="templates"
      ? {select(){return this;},eq(){return this;},single:async()=>({data:santa.row(100)})}
      : {insert:async row=>{calls.push(["insert",row]);return {};},update:()=>({eq:async()=>({})})},
      async rpc(name,input){
        calls.push([name,input]);
        if(name==="reserve_santa_trial")return {data:used?{unavailable:true}:{order_id:input.p_order_id,charged_tokens:0,balance_tokens:0}};
        return {data:user.balance_tokens-input.p_tokens};
      }},
  });
  vm.runInContext(source.slice(source.indexOf("async function createPaidPlatformOrder"),source.indexOf("async function normalizeGenjutsuImageUrls")),context);
  const identity={authUserId:"identity-mapped-by-server"};
  const short={child_name:"Маша",greeting_text:"С Новым годом!"};
  const longer={...short,greeting_text:"С Новым годом! Пусть сбудутся твои мечты!"};
  const order=(options,freeTrial)=>context.createPaidPlatformOrder(identity,santa.SLUG,[],"720p",options,{freeTrial,requestId:orderId});
  assert.equal((await order(short,true)).charged_tokens,0);
  assert.equal(calls[0][1].p_user_id,user.id);
  assert.deepEqual(calls.map(([name])=>name),["reserve_santa_trial"]);
  used=true;
  await assert.rejects(order(short,true),{code:"TRIAL_UNAVAILABLE"});
  await assert.rejects(order(longer,true),{code:"INVALID_TRIAL"});
  await assert.rejects(order(short,false),{code:"INSUFFICIENT_BALANCE"});
  user.balance_tokens=1000;
  assert.equal((await order(short,false)).charged_tokens,50);
  assert.ok((await order(longer,false)).charged_tokens>50);
});

test("parallel worker attempts submit once; a polling retry reuses the provider job",async()=>{
  const saved={id:"trial",template_slug:santa.SLUG,status:"photo_uploaded",paid:true,santa_trial_state:"reserved",
    template_options:santa.validate({child_name:"Маша",greeting_text:"С Новым годом!"})};
  let submissions=0,polls=0;
  const context=vm.createContext({
    santa,GENJUTSU_POLL_TIMEOUT_MS:1,console,
    supabase:{from:()=>({update(values){
      const filters=[];
      const apply=()=>{
        if(!filters.every(([field,value])=>saved[field]===value))return {data:null};
        Object.assign(saved,values);
        return {data:{id:saved.id}};
      };
      return {eq(field,value){filters.push([field,value]);return this;},
        select(){return this;},async maybeSingle(){return apply();},then(resolve){resolve(apply());}};
    }})},
    createGeneration:async(model,payload)=>{
      assert.equal(model,santa.MODEL);assert.equal(payload.duration,5);
      submissions++;
      return {generationId:"provider-job",statusUrl:"/status"};
    },
    pollGeneration:async id=>{
      assert.equal(id,"provider-job");
      if(++polls===1)throw Error("provider lookup timeout");
      return "https://example.test/greeting.mp4";
    },
    sendTelegramVideo:async()=>{},
  });
  vm.runInContext(source.slice(source.indexOf("async function processHolidayTemplateOrder"),source.indexOf("async function processOrder(")),context);
  const first={...saved},second={...saved};
  const results=await Promise.allSettled([context.processHolidayTemplateOrder(first),context.processHolidayTemplateOrder(second)]);
  assert.equal(results.filter(result=>result.status==="rejected").length,1);
  assert.equal(submissions,1);
  assert.equal(saved.santa_trial_state,"submitting");
  await context.processHolidayTemplateOrder({...saved});
  assert.equal(submissions,1);
  assert.equal(saved.santa_trial_state,"used");
  assert.equal(saved.status,"completed");
  assert.equal(saved.paid,true);
  assert.equal(saved.video_url,"https://example.test/greeting.mp4");
});
