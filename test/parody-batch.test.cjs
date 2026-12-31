const test=require("node:test");
const assert=require("node:assert/strict");
const {makeBatchWorker}=require("../parody-batch.cjs");
const text="да ".repeat(68).trim();

function fixture({failAt,unknownAt}={}){
  let order={status:"queued"};
  const submitted=[],assemblies=[];
  const store={read:async()=>structuredClone(order), async transition(_id,expected,change){
    if(order.status!==expected)return false;
    order={...order,...change};
    return true;
  }};
  const worker=makeBatchWorker({enabled:true,store,provider:{
    async submit(part,{segment}){
      submitted.push([segment,part.duration]);
      if(segment===unknownAt)throw Error("Unknown whether submitted");
      return {id:String(segment)};
    },
    async status(id){return Number(id)===failAt?{status:"failed",definitive:true}:{status:"completed",video:"clip"+id};}
  },async render(videos){assemblies.push(videos);return {path:"marked-test.mp4",marked:true,verified:true};}});
  return {run:()=>worker.run("fixture",text),submitted,assemblies,store};
}

test("three segments use one order and one quote and are dispatched once each",async()=>{
  const f=fixture();
  await Promise.all([f.run(),f.run()]);
  assert.deepEqual(f.submitted,[[0,15]]);
  assert.deepEqual(await f.run(),{status:"generating",complete:1,total:3});
  await f.run();await f.run();await f.run();
  assert.deepEqual(await f.run(),{status:"assembly_queued"});
  assert.equal((await f.store.read()).tokens,187);
  assert.deepEqual(f.submitted,[[0,15],[1,15],[2,15]]);
  assert.deepEqual(await f.run(),{status:"ready"});
  assert.deepEqual(f.assemblies,[["clip0","clip1","clip2"]]);
});

test("one failed or ambiguous segment neither triggers reruns nor produces a ready order",async()=>{
  for(const opts of [{failAt:1},{unknownAt:1}]){
    const f=fixture(opts);
    await f.run();await f.run();await f.run();
    const expected=opts.failAt?{status:"failed"}:{status:"awaiting_confirmation",complete:1,total:3};
    assert.deepEqual(await f.run(),expected);
    assert.deepEqual(await f.run(),expected);
    assert.deepEqual(f.submitted,[[0,15],[1,15]]);
    assert.equal(f.assemblies.length,0);
  }
});
