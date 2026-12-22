const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('Muse automatically selects references and preserves explicit edit or extend when valid',()=>{
  const source=fs.readFileSync(require('node:path').join(__dirname,'../assets/composer.js'),'utf8');
  const selector={value:'muse_text'};
  const context=vm.createContext({refs:[],refFiles:kind=>context.refs.filter(r=>r.kind===kind),customModel:()=>({muse:true,workflow:selector.value.slice(5)}),document:{getElementById:()=>selector},drawRefs(){},renderCustomControls(){}});
  vm.runInContext(source.slice(source.indexOf('function routeRefs('),source.indexOf('function drawRefs(')),context);
  const route=action=>context.routeRefs(action);
  route();assert.equal(selector.value,'muse_text');
  context.refs=[{kind:'image'}];route();assert.equal(selector.value,'muse_reference');
  context.refs.push({kind:'video'});route('edit');assert.equal(selector.value,'muse_edit');
  context.refs.push({kind:'image'});route();assert.equal(selector.value,'muse_edit');
  context.refs.push({kind:'audio'});route();assert.equal(selector.value,'muse_reference');
  route('extend');assert.equal(selector.value,'muse_extend');
  context.refs.push({kind:'video'});route();assert.equal(selector.value,'muse_extend');
  context.refs=[];route();assert.equal(selector.value,'muse_text');
});
