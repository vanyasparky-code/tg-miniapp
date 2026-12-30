const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
let PGlite;
try{({PGlite}=require("@electric-sql/pglite"));}catch{}

test("trial migration reserves and releases under an order-level idempotency key", {skip:!PGlite}, async()=>{
  const db=new PGlite();
  try{
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table app_users(id uuid primary key,telegram_user_id bigint,balance_tokens bigint not null);
      create table templates(slug text primary key,is_active boolean not null);
      create table orders(
        id uuid primary key,app_user_id uuid references app_users,telegram_user_id bigint,
        template_slug text references templates,original_photo_url text,original_photo_urls text[],
        selected_resolution text,template_options jsonb,status text,paid boolean,paid_at timestamptz,
        price_rub numeric,provider_request_id text,video_url text
      );
      insert into templates values ('ded_moroz_greeting',true);
    `);
    const migration=fs.readFileSync(path.join(__dirname,"../supabase/santa_trial.sql"),"utf8");
    await db.exec(migration);
    await db.exec(migration);
    const user="20000000-0000-4000-8000-000000000001";
    const other="20000000-0000-4000-8000-000000000002";
    const ids=[1,2,3,4,5].map(n=>"10000000-0000-4000-8000-00000000000"+n);
    const one=async(sql,params)=> (await db.query(sql,params)).rows[0];
    await db.query("insert into app_users values ($1,null,0),($2,1234567,0)",[user,other]);
    const reserve=async(id,duration=5,owner=user)=>(await one(
      "select reserve_santa_trial($1,$2,'https://example.test/cover.webp',$3) as value",
      [owner,id,JSON.stringify({child_name:"Маша",greeting_text:"С Новым годом!",duration})])).value;
    const claim=async(id,owner=user)=>(await one("select claim_santa_generation_goal($1,$2) as value",[owner,id])).value;
    await assert.rejects(reserve(ids[0],6),/Invalid trial request/);
    const [first,second]=await Promise.all([reserve(ids[0]),reserve(ids[1])]);
    assert.equal(first.charged_tokens,0);
    assert.equal(first.balance_tokens,0);
    assert.equal(second.unavailable,true);
    assert.deepEqual(await reserve(ids[0]),first);
    assert.equal(await claim(ids[0]),"pending");
    assert.equal(await claim(ids[0],other),"unavailable");
    assert.equal((await one("select paid, price_rub, original_photo_urls from orders where id=$1",[ids[0]])).paid,true);
    await db.query("update orders set santa_trial_state='submitting',status='processing' where id=$1",[ids[0]]);
    assert.equal((await reserve(ids[1])).unavailable,true);
    await db.query("update orders set santa_trial_state='released',status='failed' where id=$1",[ids[0]]);
    assert.equal(await claim(ids[0]),"unavailable");
    assert.equal((await reserve(ids[0])).status,"failed");
    assert.equal((await reserve(ids[1])).charged_tokens,0);
    await db.query("update orders set santa_trial_state='used',status='completed',provider_request_id='test',video_url='https://example.test/video.mp4' where id=$1",[ids[1]]);
    assert.equal((await reserve(ids[2])).unavailable,true);
    assert.equal(await claim(ids[1]),"ready");
    assert.equal(await claim(ids[1]),"claimed");
    await db.query("insert into orders(id,app_user_id,template_slug,status,paid,price_rub,provider_request_id,video_url) values ($1,$2,'ded_moroz_greeting','completed',true,41,'test','https://example.test/video.mp4')",[ids[3],user]);
    assert.equal(await claim(ids[3]),"ready");
    assert.equal((await reserve(ids[4],5,other)).balance_tokens,0);
    await assert.rejects(db.exec("set role authenticated; select claim_santa_generation_goal(null,null)"),/permission denied/);
  }finally{await db.close();}
});
