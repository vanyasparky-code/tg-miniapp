const test=require("node:test");
const assert=require("node:assert/strict");
const {checkBody,starsMatch,exactAmount,checkImage}=require("../guards.cjs");

test("server-owned fields and unsupported discount codes are refused",()=>{
  for(const key of ["quantity","amount","tokens","price","promo_code","role","user_id","paid"])
    assert.throws(()=>checkBody({[key]:-1}));
  assert.equal(checkBody({package_id:"tokens-100"}).package_id,"tokens-100");
});
test("only custom checkout can opt in to a user-selected token quantity",()=>{
  assert.equal(checkBody({package_id:"custom",tokens:1},{allowTokenQuantity:true}).tokens,1);
  assert.throws(()=>checkBody({package_id:"custom",tokens:1}));
  assert.throws(()=>checkBody({package_id:"tokens-100",tokens:1},{allowTokenQuantity:true}));
  for(const key of ["amount_rub","price","discount","user_id","paid","Tokens"])
    assert.throws(()=>checkBody({package_id:"custom",tokens:1,[key]:1},{allowTokenQuantity:true}));
});
test("payment requires exact amount, currency and an unpaid order",()=>{
  assert.ok(exactAmount("525.000000",525));
  for(const value of ["524.99","525.01","0","-525","525e0"])assert.ok(!exactAmount(value,525));
  const order={paid:false,status:"video_ready_locked",price_stars:10};
  const payment={currency:"XTR",total_amount:10};
  assert.ok(starsMatch(order,payment));
  assert.ok(!starsMatch({...order,paid:true},payment));
  assert.ok(!starsMatch(order,{...payment,currency:"RUB"}));
  assert.ok(!starsMatch(order,{...payment,total_amount:-1}));
});
test("image bytes, MIME and size must match",async()=>{
  const sharp=require("sharp");
  const png=await sharp({create:{width:8,height:8,channels:3,background:"red"}}).png().toBuffer();
  const url="data:image/png;base64,"+png.toString("base64");
  await checkImage(url,1024,sharp);
  await assert.rejects(checkImage(url,8,sharp));
  await assert.rejects(checkImage(url.replace("png","jpeg"),1024,sharp));
  await assert.rejects(checkImage("data:image/png,not-a-photo",1024,sharp));
});
