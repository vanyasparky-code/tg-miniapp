const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {quote,prices}=require("../assets/parody-greeting.js");
const {retailQuote}=require("../deploy/firstvds/admin/pricing.cjs");
const {configFor}=require("../parody-worker.cjs");
let PGlite;try{({PGlite}=require("@electric-sql/pglite"));}catch{}
const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");

test("disabled config is fail-closed and all quotes match REDAKTOP base 768P pricing",()=>{
  assert.equal(configFor({}),null);
  assert.equal(configFor({REDAKTOP_PARODY_ENABLED:"true"}),null);
  assert.deepEqual(prices,Array.from({length:41},(_,i)=>retailQuote((i+5)*6,2.25).tokens));
  const plan=quote("да ".repeat(68).trim());
  assert.equal(plan.duration,45);
  assert.equal(plan.tokens,187);
  assert.deepEqual(plan.parts.map(p=>p.duration),[15,15,15]);
});

test("one atomic ledger entry per order; failed partial assembly refunds once; ready-only VK", {skip:!PGlite},async()=>{
  const db=new PGlite();
  try{
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table app_users(id uuid primary key,telegram_user_id text,balance_tokens bigint not null,updated_at timestamptz);
      create table wallet_transactions(user_id uuid references app_users,amount_tokens bigint not null,kind text,reference_type text,
       reference_id text,idempotency_key text unique,metadata jsonb);
      create table templates(slug text primary key,title text,description text,video_prompt text,photo_prompt text,price_rub integer,
       is_active boolean,cover_url text,generation_mode text,required_photo_count integer,photo_rules jsonb,available_resolutions jsonb,
       photo_model text,video_model text,aspect_ratio text,duration integer,resolution text);
      create table orders(id uuid primary key,app_user_id uuid references app_users,telegram_user_id text,template_slug text references templates,
       status text,paid boolean,paid_at timestamptz,price_rub integer,original_photo_url text,template_options jsonb,
       selected_resolution text,video_url text,error_message text,vk_generation_claimed_at timestamptz,
       created_at timestamptz default now(),updated_at timestamptz default now());
    `);
    const wallet=read("supabase/redaktop_platform.sql");
    await db.exec(wallet.slice(wallet.indexOf("create or replace function public.reserve_order_tokens"),wallet.indexOf("alter table public.app_users enable row level security")));
    await db.exec(read("supabase/parody_greeting.sql"));
    const account="10000000-0000-4000-8000-000000000001";
    const other="10000000-0000-4000-8000-000000000002";
    const first="20000000-0000-4000-8000-000000000001";
    const second="20000000-0000-4000-8000-000000000002";
    const get=async(sql,params)=> (await db.query(sql,params)).rows[0].value;
    await db.query("insert into app_users(id,balance_tokens) values ($1,187),($2,0)",[account,other]);
    const parts=quote("да ".repeat(68).trim()).parts;
    const request=(id,user=account)=>get("select reserve_parody_order($1,$2,187,$3,'https://example.test/cover.webp') as value",[user,id,JSON.stringify(parts)]);
    await assert.rejects(request(first),/template unavailable/);
    await db.exec("update templates set is_active=true where slug='putin_greeting'");
    const firstResult=await request(first);
    assert.equal(firstResult.balance_tokens,0);
    assert.equal((await request(first)).balance_tokens,0);
    assert.equal(await get("select count(*)::int as value from wallet_transactions"),1);
    await assert.rejects(request(first,other),/replay mismatch/);
    await assert.rejects(request(second),/already in progress/);
    const goal=(id,user=account)=>get("select claim_parody_generation_goal($1,$2) as value",[user,id]);
    assert.equal(await goal(first),"pending");
    const refund=()=>get("select fail_parody_order($1,'segment:0:queued') as value",[first]);
    assert.equal(await refund(),true);
    assert.equal(await refund(),false);
    assert.equal(await get("select balance_tokens::int as value from app_users where id=$1",[account]),187);
    assert.equal(await goal(first),"unavailable");
    assert.equal((await request(second)).balance_tokens,0);
    await db.query("update orders set status='completed',parody_stage='ready',video_url='https://example.test/video.mp4' where id=$1",[second]);
    assert.equal(await goal(second,other),"unavailable");
    assert.equal(await goal(second),"ready");
    assert.equal(await goal(second),"claimed");
  }finally{await db.close();}
});
