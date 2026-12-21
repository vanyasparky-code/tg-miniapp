const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");

test("template drop uses the existing file change handler in delivery order",()=>{
  const handlers={},notices=[],classes=new Set();
  let changes=0,prevented=0;
  const input={accept:"image/jpeg,image/png,image/webp",multiple:true,
    dispatchEvent(event){assert.equal(event.type,"change");changes++}};
  const zone={querySelector:()=>input,closest:()=>null,contains:()=>false,
    addEventListener:(name,fn)=>handlers[name]=fn,
    classList:{add:name=>classes.add(name),remove:name=>classes.delete(name)}};
  class DataTransfer{
    files=[];
    items={add:file=>this.files.push(file)};
  }
  const source=fs.readFileSync(require("node:path").join(__dirname,"../assets/composer.js"),"utf8");
  vm.runInNewContext(source.slice(source.indexOf("function bindUploadDropZones()"))+"\nbindUploadDropZones();",{
    document:{querySelectorAll:()=>[zone]},DataTransfer,Event:class{constructor(type){this.type=type}},toast:message=>notices.push(message)
  });
  const drop=files=>({dataTransfer:{types:["Files"],files},preventDefault:()=>prevented++,stopPropagation(){}});
  const files=[{name:"room.jpg",type:"image/jpeg",size:100},{name:"gift.png",type:"image/png",size:200}];
  handlers.dragover(drop(files));
  assert.ok(classes.has("upload-drag"));
  handlers.drop(drop(files));
  assert.equal(changes,1);
  assert.deepEqual(input.files,files);
  assert.equal(classes.size,0);
  handlers.drop(drop([{name:"bad.html",type:"text/html",size:100}]));
  assert.equal(changes,1);
  assert.equal(notices.length,1);
  assert.equal(prevented,3);
});
