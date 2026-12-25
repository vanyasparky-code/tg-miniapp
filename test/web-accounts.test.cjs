const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.join(__dirname, "..");

test("Muse routes four modes, bills only output seconds, and validates measured clips",async()=>{
  const {context,database}=workerFixture();
  const models=vm.runInContext("CUSTOM_VIDEO_MODELS",context);
  let draft,charged;
  database.from=()=>({insert:async row=>{draft=row;return {}},update:()=>({eq:async()=>({})})});
  database.rpc=async(name,args)=>{charged=args.p_tokens;return {data:1000-charged}};
  context.upsertPlatformUser=async()=>({id:"profile",balance_tokens:1000});
  context.signWebUpload=async p=>"https://example.invalid/"+p;
  let clipDuration=5;
  context.probeVideoUrl=async()=>({duration:clipDuration,size:1000});
  const base={prompt:"Scene",duration:10,resolution:"720p",aspect_ratio:"16:9"};
  const v="auth-a/v.mp4",a="auth-a/a.mp3";
  for(const [mode,endpoint,videos,audio] of [["text","text-to-video",[],[]],["reference","reference-to-video",[v],[a]],["edit","edit",[v],[]],["extend","extend",[v,v],[a]]]){
    await context.createPaidCustomGeneration({authUserId:"auth-a"},{...base,model_key:"muse_"+mode,video_urls:videos,audio_urls:audio});
    assert.equal(draft.model_id,"meta/muse-video-2.0/"+endpoint);
    assert.equal(draft.provider_cost_usd,.8);
    assert.equal(draft.billed_seconds,10);
    assert.equal(charged,context.calculateGenerationRetailPrice(.8,100).priceTokens);
    const body=context.buildCustomGenerationPayload(draft);
    assert.equal(body.duration,10);
    assert.equal(body.aspect_ratio,"16:9");
    assert.equal(body.generate_audio,undefined);
    if(mode==="edit"||mode==="extend")assert.equal(body.video_url,v);
    if(mode==="reference"||mode==="extend")assert.deepEqual([...body.video_urls],[v]);
    if(audio.length)assert.deepEqual([...body.audio_urls],[a]);
  }
  assert.throws(()=>context.wanPricing(models.muse_text,0,3,"720p"));
  assert.throws(()=>context.wanPricing(models.muse_text,0,10,"1080p"));
  charged=null;clipDuration=3;
  await assert.rejects(context.createPaidCustomGeneration({authUserId:"auth-a"},{...base,model_key:"muse_edit",video_urls:[v]}));
  assert.equal(charged,null);
  clipDuration=16;
  await assert.rejects(context.createPaidCustomGeneration({authUserId:"auth-a"},{...base,model_key:"muse_extend",video_urls:[v,v]}));
  assert.equal(charged,null);
});

test("holiday payload locks room orientation, builtin identity and both camera modes", () => {
  const holiday = require("../holiday-template.cjs");
  for (const [width, height, ratio] of [[1920,1080,"16:9"],[1080,1920,"9:16"],[1000,1000,"1:1"],[1200,900,"4:3"]]) {
    for (const character of ["ded_moroz", "santa"]) for (const camera of ["static", "handheld"]) {
      const body = holiday.payload("https://redaktop.pro", ["room", "gift"], {character,camera,room_dimensions:{width,height}}, "1080p");
      assert.equal(body.aspect_ratio, ratio);
      assert.equal(body.duration, 15);
      assert.equal(body.resolution, "720p");
      assert.equal(holiday.MODEL, "meta/muse-video-2.0/reference-to-video");
      assert.equal(body.generate_audio, undefined);
      assert.deepEqual(body.image_urls.slice(0,2), ["room", "gift"]);
      assert.ok(body.image_urls[2].endsWith(character+".webp"));
      assert.match(body.prompt, camera === "static" ? /STATIC CAMERA/ : /SECRET HANDHELD CAMERA/);
      assert.match(body.prompt, /gift does NOT disappear/);
      assert.match(body.prompt, /one continuous shot, no cuts/i);
      assert.match(body.prompt, /no eye contact|never looks toward the camera/i);
    }
  }
  for (const resolution of ["480p", "720p", "1080p"]) {
    const body = holiday.payload("https://redaktop.pro", ["room", "gift"], {camera:"handheld",room_dimensions:{width:1080,height:1920}}, resolution);
    assert.equal(body.resolution, "720p");
    assert.match(body.prompt, /authentic handheld iPhone/i);
    assert.match(body.prompt, /pinch zoom/);
    assert.match(body.prompt, /1x to approximately 1\.15x/);
    assert.match(body.prompt, /never walks forward or enters the room/);
    assert.match(body.prompt, /small breathing-induced sway/);
  }
  assert.throws(() => holiday.payload("base", ["room"], {}, "1080p"));
  for (let count = 1; count <= 5; count++) {
    const photos = ["room", ...Array.from({length: count}, (_, i) => `gift${i+1}`)];
    for (const [character,name] of [["ded_moroz","Ded Moroz"],["santa","Santa Claus"]]) for(const camera of ["static","handheld"]) {
      const body = holiday.payload("https://redaktop.pro", photos, {character,camera,room_dimensions:{width:1080,height:1920}}, "1080p");
      assert.deepEqual(body.image_urls.slice(0,-1), photos);
      assert.match(body.prompt, new RegExp(`${name} from @Image${count+2}`));
      assert.match(body.prompt, new RegExp(`@Image${count+1}`));
      assert.match(body.prompt, /one continuous shot, no cuts/i);
      if(character==="santa")assert.doesNotMatch(body.prompt,/staff/);
    }
  }
  assert.throws(() => holiday.payload("base", Array(7).fill("photo"), {}, "1080p"));
});

test("holiday uses fixed pricing and resumes the saved provider job", async () => {
  const {context,database} = workerFixture();
  for (const resolution of ["480p","720p","1080p"]) {
    assert.equal(context.getTemplateTokenPrice({slug:"gift_under_tree",generation_mode:"happy_wan_gift_template",price_rub:999}, resolution), 114);
  }
  const updates=[];
  database.from=()=>({update: values=>({eq:async()=>{updates.push(values);return {}}})});
  context.orderPhotoUrlsForProvider=async()=>["room", "gift"];
  context.createGeneration=async()=>{throw Error("Must reuse saved request")};
  context.pollGeneration=async(id)=>{assert.equal(id,"saved");return "result"};
  context.sendTelegramVideo=async()=>{};
  await context.processHolidayTemplateOrder({id:"test",provider_request_id:"saved",template_options:{room_dimensions:{width:1920,height:1080}}});
  assert.equal(updates.find(row=>row.status==="completed").video_url,"result");
});

test("custom top-up quantity is validated and priced without a package discount",()=>{
  const {context}=workerFixture();
  for(const quantity of [1,114,2000,5000,5001,100000]){
    const p=context.resolveTokenPackage("custom",quantity);
    assert.equal(p.tokens,quantity);
    assert.equal(p.priceRub,quantity*2.5);
  }
  for(const quantity of [-1,0,1.5,100001,Infinity,"100",null,undefined])assert.throws(()=>context.resolveTokenPackage("custom",quantity));
  assert.equal(context.resolveTokenPackage("tokens-2000",1).priceRub,4500);
  assert.throws(()=>context.resolveTokenPackage("__proto__",100));
});

test("Robokassa signs a single full-payment service receipt for every checkout",()=>{
  const {context}=workerFixture(undefined,{ROBOKASSA_MERCHANT_LOGIN:"demo",ROBOKASSA_PASSWORD1:"test-one",ROBOKASSA_PASSWORD2:"test-two",ROBOKASSA_TEST:"1"});
  const crypto=require("node:crypto");
  for(const [tokens,amount] of [[1,2.5],[500,1200],[100000,250000]]){
    const checkout=context.createRobokassaTokenPaymentUrl({id:"test-id",tokens,amount_rub:amount,robokassa_inv_id:"123"},"ru");
    const q=new URL(checkout.paymentUrl).searchParams;
    const receipt=q.get("Receipt"),parsed=JSON.parse(decodeURIComponent(receipt));
    assert.equal(parsed.sno,"usn_income");
    assert.equal(parsed.items.length,1);
    assert.deepEqual(parsed.items[0],{name:`Пакет доступа к сервису REDAKTOP - ${tokens} токенов`,quantity:1,sum:amount,payment_method:"full_payment",payment_object:"service",tax:"none"});
    assert.equal(q.get("SignatureValue"),crypto.createHash("md5").update(`demo:${amount.toFixed(2)}:123:${receipt}:test-one:Shp_paymentId=test-id:Shp_paymentType=tokens`).digest("hex"));
    assert.equal(q.get("IsTest"),"1");
    assert.equal(q.has("IncCurrLabel"),false);
    assert.equal(q.has("SuccessUrl2"),false);
    assert.equal(q.has("FailUrl2"),false);
  }
  const q=new URL(context.createRobokassaPaymentUrl({id:"legacy-id",price_rub:299,robokassa_inv_id:"124"})).searchParams;
  assert.equal(JSON.parse(decodeURIComponent(q.get("Receipt"))).items[0].sum,299);
  assert.equal(q.get("SignatureValue"),crypto.createHash("md5").update(`demo:299.00:124:${q.get("Receipt")}:test-one:Shp_orderId=legacy-id`).digest("hex"));
});

test("holiday catalog exposes only fixed 720p and 114 tokens even with stale database settings",async()=>{
  const {context,database}=workerFixture();
  const template={slug:"gift_under_tree",generation_mode:"happy_wan_gift_template",available_resolutions:["480p","1080p"],price_rub:1};
  database.from=()=>({select(){return this},eq(){return this},order(){return this},then(resolve){resolve({data:[template]})}});
  const catalog=await context.getPlatformCatalog(),row=catalog.templates[0];
  assert.equal(row.video_model,"muse_reference");
  assert.equal(row.resolution,"720p");
  assert.deepEqual([...row.available_resolutions],["720p"]);
  assert.deepEqual({...row.price_tokens_by_resolution},{"720p":114});
  assert.equal(row.price_rub,256.5);
  assert.equal(catalog.custom_token_package.price_per_token_rub,2.5);
  assert.equal(catalog.custom_token_package.max_tokens,100000);
});

test("custom checkout stores server-priced tokens before creating signed payment link",async()=>{
  const {context,database}=workerFixture();
  let row;
  context.upsertPlatformUser=async()=>({id:"profile",telegram_user_id:"1"});
  context.createRobokassaTokenPaymentUrl=payment=>({invId:"mock",paymentUrl:"https://example.invalid/checkout"});
  database.from=()=>({insert(value){row=value;return this},select(){return this},single:async()=>({data:{id:"mock",...row}}),update:()=>({eq:async()=>({})})});
  const result=await context.createTokenCheckout({},"custom",true,"ru",114);
  assert.equal(row.amount_rub,285);assert.equal(row.tokens,114);assert.equal(result.amount_rub,285);
  row=null;
  await assert.rejects(context.createTokenCheckout({},"custom",true,"ru",-1));
  assert.equal(row,null);
});

test("custom checkout HTTP body reaches server pricing without allowing price overrides",async()=>{
  const {context,database}=workerFixture(undefined,{ROBOKASSA_MERCHANT_LOGIN:"demo",ROBOKASSA_PASSWORD1:"test-one",ROBOKASSA_PASSWORD2:"test-two",ROBOKASSA_TEST:"1"});
  const {EventEmitter}=require("node:events");
  let row;
  context.writeIdentity=async()=>({authUserId:"auth-a"});
  context.upsertPlatformUser=async()=>({id:"profile",telegram_user_id:null});
  database.from=()=>({insert(value){row=value;return this},select(){return this},single:async()=>({data:{id:"mock",...row}}),update:()=>({eq:async()=>({})})});
  async function request(body,pathname="/api/token-checkout"){
    const req=new EventEmitter();req.method="POST";req.headers={"content-type":"application/json"};
    let response;
    const res={setHeader(){},end(text){response=JSON.parse(text)}};
    row=null;
    const pending=context.handlePlatformApiRequest(req,res,new URL("https://redaktop.pro"+pathname));
    req.emit("data",typeof body==="string"?body:JSON.stringify(body));req.emit("end");
    await pending;
    return {status:res.statusCode,body:response};
  }
  const base={init_data:"",package_id:"custom",legal_accepted:true,language:"ru"};
  for(const tokens of [1,114,100000]){
    const result=await request({...base,tokens});
    assert.equal(result.status,200);
    assert.equal(row.tokens,tokens);assert.equal(row.amount_rub,tokens*2.5);
    assert.equal(row.checkout_source,"web");
    const q=new URL(result.body.payment_url).searchParams;
    assert.equal(q.get("IsTest"),"1");
    assert.equal(JSON.parse(decodeURIComponent(q.get("Receipt"))).items[0].sum,tokens*2.5);
    for(const key of ["SuccessUrl2","FailUrl2","SuccessUrl2Method","FailUrl2Method"])assert.equal(q.has(key),false);
    const signatureBase=`${q.get("MerchantLogin")}:${q.get("OutSum")}:${q.get("InvId")}:${q.get("Receipt")}:test-one:Shp_paymentId=${q.get("Shp_paymentId")}:Shp_paymentType=tokens`;
    assert.equal(q.get("SignatureValue"),require("node:crypto").createHash("md5").update(signatureBase).digest("hex"));
  }
  // Both verified Mini App and browser bearer checkouts use the proven
  // provider-default return configuration; injected destinations are ignored.
  context.writeIdentity=async()=>({id:"telegram-user"});
  const mini=await request({...base,tokens:1,init_data:"signed-telegram-fixture",checkout_source:"web"});
  assert.equal(row.checkout_source,"telegram");
  const miniQuery=new URL(mini.body.payment_url).searchParams;
  assert.equal(miniQuery.has("SuccessUrl2"),false);
  assert.equal(miniQuery.has("FailUrl2"),false);
  const webTelegram=await request({...base,tokens:1,checkout_source:"telegram",return_url:"https://untrusted.invalid/",success_url:"https://untrusted.invalid/"});
  assert.equal(row.checkout_source,"web");
  const webTelegramQuery=new URL(webTelegram.body.payment_url).searchParams;
  assert.equal(webTelegramQuery.has("SuccessUrl2"),false);
  assert.equal(webTelegramQuery.has("FailUrl2"),false);
  assert.equal(webTelegramQuery.has("return_url"),false);
  assert.equal(webTelegramQuery.has("success_url"),false);
  for(const tokens of [0,-1,1.5,"1",100001]){
    assert.equal((await request({...base,tokens})).status,400);assert.equal(row,null);
  }
  for(const extra of [{amount_rub:0.01},{price_rub:0.01},{user_id:"other"},{paid:true}]){
    assert.equal((await request({...base,tokens:1,...extra})).status,400);assert.equal(row,null);
  }
  assert.equal((await request({package_id:"tokens-100",legal_accepted:true})).status,200);
  assert.equal(row.tokens,100);assert.equal(row.amount_rub,250);
  assert.equal((await request({...base,tokens:1},"/api/orders")).status,400);
  assert.equal((await request("{")).body.error,"Invalid JSON body");
  assert.equal((await request({...base,tokens:1,paid:true})).body.error,"Invalid request");
});

test("top-up modal has no card explanation and uses token declension",()=>{
  const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
  const modal=html.slice(html.indexOf("function packageModal("),html.indexOf("async function loadAccount("));
  assert.doesNotMatch(modal,/payment-card-info|Российские и иностранные карты|Доступность иностранной карты/);
  assert.match(modal,/title:formatTokens\(p.tokens\)/);
});

test("Wan Prime uses output duration and a higher rate only for video input",async()=>{
  const {context,database}=workerFixture();
  let draft;
  database.from=()=>({insert:async row=>{draft=row;return {}},update:()=>({eq:async()=>({})})});
  database.rpc=async()=>({data:500});
  context.upsertPlatformUser=async()=>({id:"profile",balance_tokens:1000});
  context.signWebUpload=async p=>"https://example.invalid/"+p;
  context.probeVideoUrl=async()=>({duration:10,size:1000});
  const base={prompt:"Scene",duration:5,resolution:"1080p",aspect_ratio:"auto"};
  await context.createPaidCustomGeneration({authUserId:"auth-a"},{...base,model_key:"wan_prime_text"});
  assert.equal(draft.provider_cost_usd,1.05);
  assert.equal(context.buildCustomGenerationPayload(draft).aspect_ratio,"adaptive");
  await context.createPaidCustomGeneration({authUserId:"auth-a"},{...base,model_key:"wan_prime_reference",video_urls:["auth-a/1.mp4"],audio_urls:["auth-a/s.mp3"]});
  assert.equal(draft.provider_cost_usd,2.1705);
  assert.equal(draft.billed_seconds,5);
  assert.deepEqual([...context.buildCustomGenerationPayload(draft).video_urls],["auth-a/1.mp4"]);
  await assert.rejects(context.createPaidCustomGeneration({authUserId:"auth-a"},{...base,model_key:"wan_prime_text",duration:31}));
});

test("MAGI-2 bills requested output only and preserves reference media",async()=>{
  const {context,database}=workerFixture();
  let draft;
  database.from=()=>({insert:async row=>{draft=row;return {}},update:()=>({eq:async()=>({})})});
  database.rpc=async()=>({data:500});
  context.upsertPlatformUser=async()=>({id:"profile",balance_tokens:1000});
  context.signWebUpload=async p=>"https://example.invalid/"+p;
  context.probeVideoUrl=async()=>({duration:10,size:1000});
  const input={model_key:"magi_reference",video_urls:["auth-a/1.mp4","auth-a/2.mp4"],audio_urls:["auth-a/s.mp3"],duration:5,resolution:"1080p",aspect_ratio:"16:9"};
  await context.createPaidCustomGeneration({authUserId:"auth-a"},input);
  assert.equal(draft.provider_cost_usd,0.4);
  assert.equal(draft.billed_seconds,5);
  const payload=context.buildCustomGenerationPayload(draft);
  assert.deepEqual([...payload.video_urls],input.video_urls);
  assert.deepEqual([...payload.audio_urls],input.audio_urls);
  assert.equal(payload.prompt,undefined);
  await assert.rejects(context.createPaidCustomGeneration({authUserId:"auth-a"},{...input,resolution:"720p"}),/1080p/);
});

test("Seedance references include every clip and audio but only bill video seconds",async()=>{
  const {context,database}=workerFixture();
  const input={model_key:"seedance_2_5_reference",video_urls:["auth-a/1.mp4","auth-a/2.mp4"],audio_urls:["auth-a/s.mp3"],duration:5,resolution:"720p"};
  let draft;
  database.from=()=>({insert:async row=>{draft=row;return {}},update:()=>({eq:async()=>({})})});
  database.rpc=async()=>({data:500});
  context.upsertPlatformUser=async()=>({id:"profile",balance_tokens:1000});
  context.signWebUpload=async p=>"https://example.invalid/"+p;
  context.probeVideoUrl=async(url,kind)=>({duration:kind==="audio"?80:4});
  const submit=()=>context.createPaidCustomGeneration({authUserId:"auth-a"},input);
  await submit();
  const body=context.buildCustomGenerationPayload(draft);
  assert.deepEqual([...body.video_urls],input.video_urls);
  assert.deepEqual([...body.audio_urls],input.audio_urls);
  assert.equal(draft.billed_seconds,13);
  input.model_key="seedance_2_reference";
  input.video_urls=[];
  await assert.rejects(submit(),/изображение/);
});

test("Imported media modes measure video only, enforce limits and retain request shape",async()=>{
  const {context,database}=workerFixture();
  const parse=require("../deploy/firstvds/admin/import.cjs");
  const id="11111111-1111-1111-1111-111111111111";
  const list=maxItems=>({type:"array",items:{type:"string"},maxItems});
  const query={select(){return this},eq(){return this},data:[]};
  let draft,charged;
  database.from=table=>table==="generation_models"?query:{
    insert:async row=>{draft=structuredClone(row);return {}},update:()=>({eq:async()=>({})})
  };
  database.rpc=async(name,args)=>{charged=args.p_tokens;return {data:1000-charged}};
  context.upsertPlatformUser=async()=>({id:"profile",balance_tokens:1000});
  context.signWebUpload=async p=>"https://example.invalid/"+p;
  context.probeVideoUrl=async(url,kind)=>({duration:kind==="audio"?100:10});
  for(const mode of ["reference","edit","extend"]){
    const ref=mode==="reference",edit=mode==="edit";
    const schema={required:ref?["prompt"]:["prompt","video_url"],properties:{
      prompt:{type:"string"},duration:{type:"integer",default:edit?-1:5},
      ...(ref?{video_urls:list(2)}:{video_url:{type:"string"}}),
      ...(ref||edit?{audio_urls:list(1),image_urls:list(3)}:{})
    }};
    const config={...parse(JSON.stringify({name:"QA",model_id:"qa/"+mode,category:"video2video",
      pricing:"USD per second, input video + output",input_schema:schema})),cost:0.2};
    query.data=[{id,revision:1,config}];
    const submit=(video_urls,audio_urls)=>context.createPaidCustomGeneration({authUserId:"auth-a"},
      {model_key:"api_"+id+"_1",prompt:"Scene",seconds:1,video_urls,audio_urls});
    const v="auth-a/v.mp4",a="auth-a/a.mp3";
    charged=null;
    await assert.rejects(submit([v,v,v],[]));
    await assert.rejects(submit([v],[a,a]));
    if(!ref)await assert.rejects(submit([],[]));
    assert.equal(charged,null);
    await submit(ref?[v,v]:[v],ref||edit?[a]:[]);
    assert.equal(draft.provider_cost_usd,ref?5:edit?4:3);
    assert.equal(charged,ref?312:edit?261:205);
    const payload=context.buildCustomGenerationPayload(draft);
    assert.equal(payload.duration,edit?-1:5);
    if(ref)assert.deepEqual(payload.video_urls,[v,v]);else assert.equal(payload.video_url,v);
    if(ref||edit)assert.deepEqual(payload.audio_urls,[a]);
  }
});

test("Published models pin price, endpoint and payload; stale revisions cannot charge",async()=>{
  const {context,database}=workerFixture();
  const id="11111111-1111-1111-1111-111111111111";
  const config={kind:"photo",path:"example/photo",label:"Photo",mode:"Text",unit:"fixed",cost:0.1,image:"",duration:0,ratio:"",resolution:"",sendDuration:false};
  let draft,charged;
  const query={select(){return this},eq(){return this},data:[{id,revision:1,config}]};
  database.from=table=>table==="generation_models"?query:{
    insert:async row=>{draft=structuredClone(row);return {}},
    update:()=>({eq:async()=>({})})
  };
  database.rpc=async(name,args)=>{charged=args.p_tokens;return {data:1000-charged}};
  context.upsertPlatformUser=async()=>({id:"profile",balance_tokens:1000});
  const submit=()=>context.createPaidCustomGeneration({authUserId:"auth-a"},{model_key:"api_"+id+"_1",prompt:"Scene",duration:29});
  await submit();
  assert.equal(charged,18);
  assert.equal(draft.output_format,"image");
  Object.assign(config,{kind:"video",path:"example/video",duration:6,unit:"second",sendDuration:true});
  assert.deepEqual({...context.buildCustomGenerationPayload(draft)},{prompt:"Scene"});
  await submit();
  assert.equal(draft.model_id,"example/video");
  assert.equal(charged,53);
  assert.equal(context.buildCustomGenerationPayload(draft).duration,6);
  query.data[0].revision++;charged=null;
  await assert.rejects(submit(),/Обновите/);
  assert.equal(charged,null);
});

test("Happy Wan queues references at measured cost and rejects overlong input before reservation",async()=>{
  const {context,database}=workerFixture();
  const identity={authUserId:"auth-a"};
  const input={model_key:"wan_reference",prompt:"Scene",resolution:"720p",aspect_ratio:"auto",
    duration:5,seconds:0,video_urls:["auth-a/one.mp4","auth-a/two.mp4"],audio_urls:["auth-a/song.mp3"]};
  let draft,status,charged,seconds=4.5;
  context.upsertPlatformUser=async()=>({id:"profile",balance_tokens:1000});
  context.signWebUpload=async path=>"https://example.invalid/"+path;
  context.probeVideoUrl=async (url,kind)=>({duration:kind==="audio"?100:seconds});
  database.from=table=>{
    assert.equal(table,"custom_generations");
    return {
      insert:async row=>{draft=row;return {}},
      update:row=>({eq:async()=>{status=row.status;return {}}})
    };
  };
  database.rpc=async(name,args)=>{
    assert.equal(name,"reserve_order_tokens");
    charged=args.p_tokens;
    return {data:1000-charged};
  };
  await context.createPaidCustomGeneration(identity,input);
  assert.equal(draft.model_id,"alibaba/happy-wan/reference-to-video");
  assert.equal(draft.billed_seconds,14);
  assert.equal(draft.provider_cost_usd,1.4);
  assert.equal(status,"queued");
  assert.equal(charged,108);
  seconds=23;charged=null;
  await assert.rejects(context.createPaidCustomGeneration(identity,input),/Happy Wan/);
  assert.equal(charged,null);
});

test("Retail pricing interpolates markup with a 30 ruble minimum profit",()=>{
  const {context}=workerFixture();
  for(const [usd,tokens] of [[0.001,14],[0.255,28],[0.3,32],[0.525,47],[1.05,84],[2.1705,154]]){
    const price=context.calculateGenerationRetailPrice(usd,100);
    assert.equal(price.priceTokens,tokens);
    assert.ok(price.retailPriceRub-price.providerCostRub>=30-0.005);
  }
});

test("Happy Wan prices all measured input seconds plus output, edits double input",()=>{
  const {context}=workerFixture();
  const models=vm.runInContext("CUSTOM_VIDEO_MODELS",context);
  const price=(key,input,duration,res="480p")=>context.wanPricing(models[key],input,duration,res);
  assert.equal(price("wan_text",0,5).providerCostUsd,.25);
  assert.equal(price("wan_image",0,5,"720p").providerCostUsd,.5);
  assert.equal(price("wan_reference",10,5).providerCostUsd,.75);
  assert.equal(price("wan_edit",10,5).providerCostUsd,1);
  assert.equal(price("wan_extend",2.5,5,"1080p").providerCostUsd,1.5);
  assert.equal(price("wan_text",0,5).priceTokens,27);
  assert.throws(()=>price("wan_reference",45.1,5));
  assert.throws(()=>price("wan_extend",0,5));
  assert.throws(()=>price("wan_text",0,46));
  assert.throws(()=>price("wan_text",0,-1));
});

test("Happy Wan payloads use only mode-specific fields",()=>{
  const {context}=workerFixture();
  function payload(mode,images=[],videos=[],audio=[],endOnly=false){
    return context.buildCustomGenerationPayload({model_key:"wan_"+mode,prompt:"Scene",
      image_urls:images,wan_media:{videos,audio,endOnly},resolution:"720p",aspect_ratio:"auto",generate_audio:true,duration:5});
  }
  assert.equal(payload("text").aspect_ratio,"auto");
  assert.equal(payload("image",["first","last"]).end_image_url,"last");
  assert.equal(payload("image",["last"],[],[],true).image_url,undefined);
  const ref=payload("reference",[],["one","two"],["song"]);
  assert.deepEqual(ref.video_urls,["one","two"]);
  assert.deepEqual(ref.audio_urls,["song"]);
  assert.equal(ref.image_urls,undefined);
  const edit=payload("edit",[],["clip"]);
  assert.equal(edit.duration,-1);
  assert.equal(edit.aspect_ratio,undefined);
  assert.equal(payload("extend",[],["clip"]).video_url,"clip");
});

test("Tektonik uses the standard server rates for 14 seconds", () => {
  const {context}=workerFixture();
  const t={slug:"tektonik",duration:14,generation_mode:"genjutsu_motion_template"};
  assert.deepEqual(["480p","720p","1080p"].map(r=>context.getTemplateTokenPrice(t,r)),[157,301,661]);
});

test("Telegram upload references belong to the authenticated user", () => {
  const {context}=workerFixture();
  const path=context.getPublicMediaPrefix()+"uploads/42/00000000-0000-4000-8000-000000000001.jpg";
  assert.equal(context.normalizeUploadedMediaUrl(path,"photo",42),path);
  assert.throws(()=>context.normalizeUploadedMediaUrl(path,"photo",43));
  assert.throws(()=>context.normalizeUploadedMediaUrl(path+"/other","photo",42));
});

function workerFixture(authUser = { id: "auth-a", user_metadata: {} }, env = {}) {
  const rows = new Map();
  const queries = [];
  const database = {
    auth: { getUser: async () => ({ data: { user: authUser }, error: null }) },
    from(table) {
      if (table === "app_users") return {
        upsert(values, options) {
          const key = `${options.onConflict}:${values[options.onConflict]}`;
          const existing=rows.get(key);
          const row = { id: `profile-${rows.size + 1}`, balance_tokens: 0, ...existing, ...values };
          const ignored=Boolean(existing&&options.ignoreDuplicates);
          if(!ignored)rows.set(key,row);
          return { select: () => ({ single: async () => ({ data: row, error: null }), maybeSingle: async () => ({data:ignored?null:row,error:null}) }) };
        },
      };
      const filters = [];
      const query = {
        select() { return query; },
        eq(column, value) { filters.push([column, value]); return query; },
        order() { return query; },
        limit() { queries.push({ table, filters }); return Promise.resolve({ data: [], error: null }); },
      };
      return query;
    },
  };
  const context = vm.createContext({
    require(name) { return name === "@supabase/supabase-js" ? { createClient: () => database } : require(name.startsWith("./") ? "."+name : name); },
    process: { env: { BOT_TOKEN: "unit-test-only", SUPABASE_URL: "https://example.invalid", ...env } },
    Buffer, URL, URLSearchParams, console, setTimeout, clearTimeout, setInterval,
  });
  const source = fs.readFileSync(path.join(root, "worker.js"), "utf8");
  assert.match(source, /\nstartWorker\(\);\s*$/);
  vm.runInContext(source.replace(/\nstartWorker\(\);\s*$/, ""), context);
  return { context, rows, queries, database };
}

test("catalog preview skips background jobs and rejects writes and payment callbacks", async () => {
  const { context } = workerFixture(undefined, { REDAKTOP_CATALOG_PREVIEW: "true" });
  let started = 0;
  context.startHttpServer = () => { started++; };
  await context.startWorker();
  assert.equal(started, 1);
  for (const [method, url, expected] of [
    ["GET", "/health", 200], ["POST", "/api/orders", 403],
    ["GET", "/robokassa-result", 403], ["POST", "/api/catalog", 403],
  ]) {
    const res = { setHeader() {}, end() {} };
    await context.handleHttpRequest({ method, url, headers: {} }, res);
    assert.equal(res.statusCode, expected);
  }
});

test("account QA permits the profile route but never starts background processing", async () => {
  const { context } = workerFixture(undefined, { REDAKTOP_ACCOUNT_QA: "true" });
  let started = 0;
  context.startHttpServer = () => { started++; };
  await context.startWorker();
  assert.equal(started, 1);
  for (const url of ["/api/token-checkout", "/api/orders", "/api/custom-generations", "/robokassa-result"]) {
    const res = { setHeader() {}, end() {} };
    await context.handleHttpRequest({ method: "POST", url, headers: {} }, res);
    assert.equal(res.statusCode, 403);
  }
});

test("Supabase identity is verified by Auth, not taken from the request body", async () => {
  const { context } = workerFixture({ id: "verified-user", user_metadata: { full_name: "Test User" } });
  const identity = await context.resolvePlatformIdentity(
    { headers: { authorization: "Bearer header.payload.signature" } },
    { authUserId: "forged-user", id: "forged-profile" },
  );
  assert.equal(identity.authUserId, "verified-user");
  assert.equal(identity.first_name, "Test User");
});

test("Telegram upload authorizes only a server-generated path for the verified user", async () => {
  const { context, database } = workerFixture();
  const signed = [];
  database.storage = {
    from(bucket) {
      assert.equal(bucket, "media");
      return {
        async createSignedUploadUrl(path) {
          signed.push(path);
          return { data: { token: "test-signature" }, error: null };
        },
      };
    },
  };
  await assert.rejects(context.createTelegramUpload({ authUserId: "web-a" }, "image/png", 100), { statusCode: 403 });
  await assert.rejects(context.createTelegramUpload({ id: "1/other" }, "image/png", 100), { statusCode: 403 });
  await assert.rejects(context.createTelegramUpload({ id: 123 }, "text/html", 100), { statusCode: 400 });
  await assert.rejects(context.createTelegramUpload({ id: 123 }, "image/png", 201 * 1024 * 1024), { statusCode: 400 });
  const ticket = await context.createTelegramUpload({ id: 123 }, "image/png", 100);
  assert.match(ticket.path, /^uploads\/123\/[0-9a-f-]{36}\.png$/);
  assert.equal(ticket.token, "test-signature");
  assert.deepEqual(signed, [ticket.path]);
});

test("production domains can access the API without allowing unrelated origins", () => {
  const { context } = workerFixture();
  for (const origin of ["https://redaktop.pro", "https://www.redaktop.pro", "https://tg-miniapp-liart.vercel.app"]) {
    assert.equal(context.isAllowedFrontendOrigin(origin), true);
    const headers = {};
    context.applyCorsHeaders({ headers: { origin } }, { setHeader: (name, value) => { headers[name] = value; } });
    assert.equal(headers["Access-Control-Allow-Origin"], origin);
  }
  assert.equal(context.isAllowedFrontendOrigin("https://redaktop.pro.example.com"), false);
  context.process.env.FRONTEND_ORIGINS = "https://configured.example";
  assert.equal(context.isAllowedFrontendOrigin("https://configured.example"), true);
  assert.equal(context.isAllowedFrontendOrigin("https://redaktop.pro"), false);
});

test("invalid Supabase sessions cannot access a profile", async () => {
  const { context, database } = workerFixture();
  database.auth.getUser = async () => ({ data: { user: null }, error: new Error("Invalid token") });
  await assert.rejects(
    context.resolvePlatformIdentity({ headers: { authorization: "Bearer invalid.test.jwt" } }),
    error => error.statusCode === 401 && error.apiCode === "AUTH_REQUIRED",
  );
});

test("repeated profile loads preserve the ID and balance", async () => {
  const { context, rows } = workerFixture();
  const identity = { authUserId: "auth-a", first_name: "Test User" };
  const first = await context.getPlatformAccount(identity);
  rows.get("auth_user_id:auth-a").balance_tokens = 37;
  const second = await context.getPlatformAccount(identity);
  assert.equal(first.user.id, second.user.id);
  assert.equal(first.registration_created, true);
  assert.equal(second.registration_created, false);
  assert.equal(second.balance_tokens, 37);
  assert.equal(rows.size, 1);
});

test("different users and Telegram accounts have separate profiles", async () => {
  const { context } = workerFixture();
  const first = await context.getPlatformAccount({ authUserId: "auth-a" });
  const second = await context.getPlatformAccount({ authUserId: "auth-b" });
  const telegram = await context.getPlatformAccount({ id: "auth-a" });
  assert.notEqual(first.user.id, second.user.id);
  assert.notEqual(first.user.id, telegram.user.id);
});

test("web history is scoped to the saved platform profile", async () => {
  const { context, queries } = workerFixture();
  const identity = { authUserId: "auth-a" };
  const account = await context.getPlatformAccount(identity);
  await context.getPlatformHistory(identity);
  assert.deepEqual(queries, [
    { table: "orders", filters: [["app_user_id", account.user.id]] },
    { table: "custom_generations", filters: [["user_id", account.user.id]] },
  ]);
});

test("existing Telegram browser sessions still work", async () => {
  const { context } = workerFixture();
  const token = context.createWebSessionToken({ id: 12345, first_name: "Test" });
  const identity = await context.resolvePlatformIdentity({ headers: { authorization: `Bearer ${token}` } });
  assert.equal(identity.id, "12345");
});

test("website auth restores a saved session and clears it on sign-out", async () => {
  const session = { user: { id: "auth-a", email: "test@example.invalid" } };
  const observed = [];
  let signedOut = false;
  const context = vm.createContext({
    window: {},
    document: { getElementById: () => null },
    location: { href: "https://example.invalid/", pathname: "/", origin: "https://example.invalid" },
    URL, URLSearchParams, setTimeout,
  });
  vm.runInContext(fs.readFileSync(path.join(root, "web-auth.js"), "utf8"), context);
  const auth = context.window.createWebsiteAuth({
    auth: {
      onAuthStateChange() {},
      getSession: async () => ({ data: { session } }),
      signOut: async () => ({ error: null }),
    },
    onSession: value => observed.push(value),
    platformSignOut: () => { signedOut = true; },
    loadProviders: async () => ({ external: { google: false } }),
  });
  await auth.init();
  assert.equal(observed[0], session);
  await auth.signOut();
  assert.equal(observed[1], null);
  assert.equal(signedOut, true);
});

test("VK purchase status is scoped to the verified account and returns no payment details", async()=>{
  const {context,database}=workerFixture();
  const checks=[];
  const paymentId="12345678-9abc-4def-8123-123456789abc";
  let owner="own-account", status="paid";
  database.from=table=>{
    const filters={};
    const q={select(columns){checks.push([table,columns]);return q;},eq(col,val){filters[col]=val;return q;},
      async maybeSingle(){checks.push([table,filters]);return {data:table==="app_users"?{id:owner}:filters.user_id==="own-account"&&filters.id===paymentId?{status}:null,error:null};}};
    return q;
  };
  let result=await context.getOwnedAnalyticsPaymentStatus({authUserId:"verified"},paymentId);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),{status:"paid"});
  assert.deepEqual(checks,[["app_users","id"],["app_users",{auth_user_id:"verified"}],["token_payments","status"],["token_payments",{id:paymentId,user_id:"own-account"}]]);
  status="pending";assert.equal((await context.getOwnedAnalyticsPaymentStatus({authUserId:"verified"},paymentId)).status,"pending");
  owner="different-account";assert.equal((await context.getOwnedAnalyticsPaymentStatus({authUserId:"verified"},paymentId)).status,"unavailable");
  await assert.rejects(context.getOwnedAnalyticsPaymentStatus({authUserId:"verified"},"invalid"));
});


test("token checkout retains original Robokassa link and signature even if passed an old web flag",()=>{
  const {context}=workerFixture(undefined,{ROBOKASSA_MERCHANT_LOGIN:"demo",ROBOKASSA_PASSWORD1:"test-one",ROBOKASSA_PASSWORD2:"test-two",ROBOKASSA_TEST:"1"});
  const crypto=require("node:crypto");
  const payment={id:"test-id",tokens:1,amount_rub:2.5,robokassa_inv_id:"123"};
  const q=new URL(context.createRobokassaTokenPaymentUrl(payment,"ru",true).paymentUrl).searchParams;
  for(const key of ["SuccessUrl2","FailUrl2","SuccessUrl2Method","FailUrl2Method"])assert.equal(q.has(key),false);
  assert.equal(q.get("SignatureValue"),crypto.createHash("md5").update(`demo:2.50:123:${q.get("Receipt")}:test-one:Shp_paymentId=test-id:Shp_paymentType=tokens`).digest("hex"));
  assert.equal(context.createRobokassaTokenPaymentUrl(payment,"ru",true).paymentUrl,context.createRobokassaTokenPaymentUrl(payment,"ru",false).paymentUrl);
});
test("payment return never trusts provider-shaped parameters and only redirects to the clean store",async()=>{
  const {context}=workerFixture();
  context.handleRobokassaResult=()=>assert.fail("Navigation must not process payments");
  context.completeVerifiedRobokassaTokenPayment=()=>assert.fail("Navigation must not issue tokens");
  for (const method of ["GET","POST","PUT"]){
    const headers={};let body;
    const req={method,url:"/api/payment-return?OutSum=2.50&InvId=123&SignatureValue=fake&Shp_paymentId=fake&return_url=https%3A%2F%2Funtrusted.invalid",headers:{host:"untrusted.invalid",origin:"https://auth.robokassa.ru"},resume(){}};
    const res={setHeader(k,v){headers[k]=v},end(value){body=value}};
    await context.handleHttpRequest(req,res);
    assert.equal(res.statusCode,method==="PUT"?405:303);
    assert.equal(headers["Cache-Control"],"no-store");
    assert.equal(headers["Referrer-Policy"],"no-referrer");
    if(method==="PUT"){assert.equal(headers.Allow,"GET, POST");assert.equal(headers.Location,undefined);}
    else{assert.equal(headers.Location,"https://redaktop.pro/");assert.equal(body,undefined);}
  }
});


test("checkout source is server-derived and missing-column fallback preserves checkout only for known schema-cache error",async()=>{
  const {context,database}=workerFixture();
  let attempts=[],updates=0;
  context.upsertPlatformUser=async()=>({id:"profile",telegram_user_id:"1"});
  context.createRobokassaTokenPaymentUrl=()=>({invId:"mock",paymentUrl:"https://example.invalid/checkout"});
  database.from=table=>{
    assert.equal(table,"token_payments");
    return {insert(value){attempts.push({...value});return this},select(){return this},single:async()=>attempts.length===1
      ?{data:null,error:{code:"PGRST204",message:"Could not find the 'checkout_source' column in the schema cache"}}
      :{data:{id:"mock",...attempts.at(-1)},error:null},update:()=>({eq:async()=>{updates++;return {}}})};
  };
  const result=await context.createTokenCheckout({id:"telegram-identity"},"custom",true,"ru",1,"web");
  assert.equal(result.payment_id,"mock");
  assert.equal(attempts.length,2);
  assert.equal(attempts[0].checkout_source,"web");
  assert.equal(Object.hasOwn(attempts[1],"checkout_source"),false);
  assert.equal(updates,1);
  // Never retry ambiguous failures or any other missing schema property.
  for(const error of [{code:"timeout",message:"network"},{code:"PGRST204",message:"Other column not found"},{code:"PGRST204",message:"checkout_source",data:{id:"existing"}}]){
    attempts=[];updates=0;
    database.from=()=>({insert(value){attempts.push({...value});return this},select(){return this},single:async()=>({data:error.data||null,error}),update:()=>assert.fail("must not update")});
    await assert.rejects(context.createTokenCheckout({id:"telegram-identity"},"custom",true,"ru",1,"telegram"));
    assert.equal(attempts.length,1);assert.equal(updates,0);
  }
  const sql=fs.readFileSync(path.join(root,"supabase/payment_checkout_source.sql"),"utf8");
  assert.match(sql,/add column if not exists checkout_source text;/i);
  assert.match(sql,/checkout_source is null or checkout_source in \('web','telegram'\)/i);
});

test("global success return verifies Password1, exact invoice/payment ID/amount and persisted source, without mutations",async()=>{
  const {context,database}=workerFixture(undefined,{ROBOKASSA_MERCHANT_LOGIN:"demo",ROBOKASSA_PASSWORD1:"test-one",ROBOKASSA_PASSWORD2:"test-two"});
  const crypto=require("node:crypto");
  const paymentId="12345678-9abc-4def-8123-123456789abc";
  const invoice="179820329543112345";
  let source="web",amount=2.5,exists=true,queries=[];
  const base=(override={},secret="test-one")=>{
    const v={OutSum:"2.500000",InvId:invoice,Shp_paymentId:paymentId,Shp_paymentType:"tokens",...override};
    const tail=Object.entries(v).filter(([k])=>k.startsWith("Shp_")).sort(([a],[b])=>a.localeCompare(b)).map(([k,val])=>k+"="+val).join(":");
    v.SignatureValue=crypto.createHash("md5").update(v.OutSum+":"+v.InvId+":"+secret+":"+tail).digest("hex");
    return new URLSearchParams(v);
  };
  database.from=table=>{
    const conditions={};
    const q={select(columns){queries.push([table,columns]);assert.doesNotMatch(columns,/status|paid|telegram_user_id|user_id|provider_payload|payment_url/);return q},eq(col,val){conditions[col]=val;return q;},
      async maybeSingle(){queries.push([table,{...conditions}]);return {data:exists&&conditions.id===paymentId&&conditions.robokassa_inv_id===invoice?{id:paymentId,robokassa_inv_id:invoice,amount_rub:amount,price_rub:amount,checkout_source:source}:null,error:null};}};
    return q;
  };
  context.handleRobokassaResult=()=>assert.fail("Must not call ResultURL");
  context.completeVerifiedRobokassaTokenPayment=()=>assert.fail("Must not issue tokens");
  assert.equal(await context.resolveRobokassaBrowserReturn(base()),"https://redaktop.pro/");
  assert.deepEqual(queries,[["token_payments","id,robokassa_inv_id,amount_rub,checkout_source"],["token_payments",{id:paymentId,robokassa_inv_id:invoice}]]);
  source="telegram";
  assert.equal(await context.resolveRobokassaBrowserReturn(base()),"https://t.me/neuro_video_repeat_bot");
  source=null;assert.equal(await context.resolveRobokassaBrowserReturn(base()),null);
  source="https://attacker.invalid/";assert.equal(await context.resolveRobokassaBrowserReturn(base()),null);
  source="web";
  amount=2.51;assert.equal(await context.resolveRobokassaBrowserReturn(base()),null);
  amount=2.5;
  exists=false;assert.equal(await context.resolveRobokassaBrowserReturn(base()),null);exists=true;
  assert.equal(await context.resolveRobokassaBrowserReturn(base({Shp_paymentId:"99999999-9abc-4def-8123-123456789abc"})),null);
  assert.equal(await context.resolveRobokassaBrowserReturn(base({InvId:"12345"})),null);
  queries=[];
  assert.equal(await context.resolveRobokassaBrowserReturn(base({},"test-two")),null);
  const tampered=base();tampered.set("OutSum","100.00");assert.equal(await context.resolveRobokassaBrowserReturn(tampered),null);
  const duplicate=base();duplicate.append("out_sum","2.500000");assert.equal(await context.resolveRobokassaBrowserReturn(duplicate),null);
  const dupShp=base();dupShp.append("shp_paymentid",paymentId);assert.equal(await context.resolveRobokassaBrowserReturn(dupShp),null);
  const extraShp=base({Shp_redirect:"https://attacker.invalid/"});assert.equal(await context.resolveRobokassaBrowserReturn(extraShp),null);
  assert.deepEqual(queries,[]);
  const legacy=new URLSearchParams({OutSum:"2.500000",InvId:invoice,Shp_orderId:paymentId});
  legacy.set("SignatureValue",crypto.createHash("md5").update("2.500000:"+invoice+":test-one:Shp_orderId="+paymentId).digest("hex"));
  assert.equal(await context.resolveRobokassaBrowserReturn(legacy),"https://t.me/neuro_video_repeat_bot");
  assert.equal(queries[0][0],"orders");
});

test("merchant return routes valid signed POST to fixed URL; unsigned/unknown/fail all show identical neutral chooser",async()=>{
  const {context,database}=workerFixture(undefined,{ROBOKASSA_MERCHANT_LOGIN:"demo",ROBOKASSA_PASSWORD1:"test-one",ROBOKASSA_PASSWORD2:"test-two"});
  const {Readable}=require("node:stream");
  const crypto=require("node:crypto");
  const id="12345678-9abc-4def-8123-123456789abc",invId="123456789";
  let source="web",lookups=0,exists=true;
  database.from=table=>{
    lookups++;
    const q={select(){return q},eq(){return q},async maybeSingle(){return {data:exists?{id,robokassa_inv_id:invId,amount_rub:2.5,checkout_source:source}:null,error:null}}};
    return q;
  };
  context.handleRobokassaResult=()=>assert.fail("No mutations");
  context.completeVerifiedRobokassaTokenPayment=()=>assert.fail("No mutations");
  const form=new URLSearchParams({OutSum:"2.50",InvId:invId,Shp_paymentId:id,Shp_paymentType:"tokens"});
  form.set("SignatureValue",crypto.createHash("md5").update("2.50:"+invId+":test-one:Shp_paymentId="+id+":Shp_paymentType=tokens").digest("hex"));
  async function request(pathname,method,query="",body="",contentType="application/x-www-form-urlencoded"){
    const req=Readable.from(body?[Buffer.from(body)]:[]);
    req.url=pathname+(query?"?"+query:"");req.method=method;req.headers={host:"untrusted.invalid",origin:"https://auth.robokassa.ru","content-type":contentType};
    const headers={};let response;
    const res={setHeader(k,v){headers[k]=v},end(v){response=v}};
    await context.handleHttpRequest(req,res);
    return {status:res.statusCode,headers,response};
  }
  const good=await request("/api/payment-return/success","POST","return_url=https%3A%2F%2Fattacker.invalid",form.toString());
  assert.equal(good.status,303);assert.equal(good.headers.Location,"https://redaktop.pro/");assert.equal(good.response,undefined);
  assert.equal(good.headers["Referrer-Policy"],"no-referrer");assert.equal(good.headers["Cache-Control"],"no-store");
  source="telegram";const tg=await request("/api/payment-return/success","GET",form.toString());
  assert.equal(tg.status,303);assert.equal(tg.headers.Location,"https://t.me/neuro_video_repeat_bot");
  const before=lookups;
  const unsigned=await request("/api/payment-return/success","GET","InvId=123456789&source=web");
  const failure=await request("/api/payment-return/fail","POST","",form.toString());
  const duplicate=await request("/api/payment-return/success","POST","OutSum=2.50",form.toString());
  const json=await request("/api/payment-return/success","POST","",JSON.stringify(Object.fromEntries(form)),"application/json");
  const oversized=await request("/api/payment-return/success","POST","",form.toString()+"&padding="+"x".repeat(17*1024));
  assert.equal(lookups,before);
  exists=false;const unknown=await request("/api/payment-return/success","GET",form.toString());
  for(const response of [unsigned,failure,duplicate,json,oversized,unknown]){
    assert.equal(response.status,200);assert.equal(response.headers.Location,undefined);
    assert.equal(response.response,unsigned.response);
    assert.match(response.response,/https:\/\/redaktop\.pro\//);
    assert.match(response.response,/https:\/\/t\.me\/neuro_video_repeat_bot/);
    assert.doesNotMatch(response.response,/123456789|SignatureValue|attacker\.invalid|paid|оплачено/);
    assert.equal(response.headers["Cache-Control"],"no-store");assert.equal(response.headers["Referrer-Policy"],"no-referrer");
  }
  const badMethod=await request("/api/payment-return/success","PUT","",form.toString());
  assert.equal(badMethod.status,405);assert.equal(badMethod.headers.Allow,"GET, POST");
});

test('Yandex link fencing rejects stale source JWTs, fails closed, and allows canonical accounts',async()=>{
  const {context,database}=workerFixture({id:'auth-a',user_metadata:{}},{YANDEX_ACCOUNT_LINKING_ENABLED:'true'});
  const req={headers:{authorization:'Bearer header.payload.signature'}};
  database.rpc=async(name,args)=>{assert.equal(name,'redaktop_yandex_source_linked');assert.equal(args.p_auth_user_id,'auth-a');return {data:true,error:null};};
  await assert.rejects(context.resolvePlatformIdentity(req),/linked. Sign in again/);
  database.rpc=async()=>({data:null,error:{message:'unavailable'}});await assert.rejects(context.resolvePlatformIdentity(req),/verify linked account/);
  database.rpc=async()=>({data:false,error:null});assert.equal((await context.resolvePlatformIdentity(req)).authUserId,'auth-a');
});
