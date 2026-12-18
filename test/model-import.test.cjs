const test=require("node:test");
const assert=require("node:assert/strict");
const parse=require("../deploy/firstvds/admin/import.cjs");
const registry=require("../deploy/firstvds/admin/model.cjs");
const input={required:["prompt"],properties:{prompt:{type:"string"}}};
const photo={name:"Photo X",model_id:"vendor/photo",category:"text2image",input_schema:input};
test("photo import ignores secrets and cost",()=>{
 const c=parse(JSON.stringify({...photo,key:"private",cost:9}));
 assert.equal(c.kind,"photo");
 assert.equal(c.cost,undefined);
 assert.equal(c.key,undefined);
 assert.equal(registry.validate({...c,cost:0.1}),undefined);
});
test("Higgsfield Markdown maps video defaults and per-second pricing",()=>{
 const schema={...input,properties:{...input.properties,duration:{default:6},image_url:{type:"string"},resolution:{default:"720p"}}};
 const c=parse(["# Model X","- **Model ID**: `vendor/model`","- **Category**: image2video","## Pricing","USD per second","### Input JSON Schema","```json",JSON.stringify(schema),"```"].join("\n"));
 assert.equal(registry.validate({...c,cost:0.2}),undefined);
 assert.equal(registry.cost({...c,cost:0.2}),1.2);
 assert.deepEqual(registry.payload(c,"scene",["a"]),{prompt:"scene",duration:6,image_url:"a",resolution:"720p"});
});
test("unsupported inputs and external endpoints fail closed",()=>{
 assert.throws(()=>parse(JSON.stringify({...photo,input_schema:{...input,required:["video_url"]}})),/video_url/);
 assert.throws(()=>parse(JSON.stringify({...photo,model_id:"https://other.invalid/example"})));
});
