const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const santa=require("../santa-template.cjs");
const holiday=require("../holiday-template.cjs");
const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");

function translator(language){
  const select={addEventListener(){}};
  const document={getElementById:()=>select,documentElement:{},body:{},head:{querySelector:()=>({})}};
  const window={};
  vm.runInNewContext(read("i18n.js"),{
    window,document,Node:{ELEMENT_NODE:1,TEXT_NODE:3},
    MutationObserver:class {observe(){}},
  });
  window.RedaktopI18n.init({fallback:language,onChange(){}});
  return window.RedaktopI18n.translate;
}

test("built-in catalog titles, descriptions and photo slots have all three translations",()=>{
  const worker=read("worker.js");
  const builtIns=worker.slice(worker.indexOf("const BUILT_IN_TEMPLATE_ROWS"),worker.indexOf("let telegramUpdateOffset"));
  const texts=[...builtIns.matchAll(/(?:title|description): "([^"]+)"|photo_rules: \[([^\]]+)\]/g)].flatMap(([,text,rules])=>
    text?[text]:[...rules.matchAll(/"([^"]+)"/g)].map(([,label])=>label));
  assert.ok(texts.length>=10);
  for(const row of [santa.row(100),holiday.row("https://redaktop.pro",100)]){
    texts.push(row.title,row.description,...row.photo_rules);
  }
  const dance=read("supabase/dance_with_dog_template.sql");
  texts.push("Танец с собачкой",...dance.match(/'Замените героев[^']+'/g).map(text=>text.slice(1,-1)));
  assertTranslations(texts);
});

function assertTranslations(texts){
  for(const language of ["ru","en","es"]){
    const translate=translator(language);
    for(const text of texts){
      const output=translate(text);
      if(language==="ru")assert.equal(output,text);
      else assert.doesNotMatch(output,/[А-Яа-яЁё]/,`${language}: ${text}`);
    }
  }
}

test("Santa captions, placeholders, dynamic errors and counters are localized; user text is excluded",()=>{
  const html=read("index.html");
  const form=html.slice(html.indexOf('id="santaGreetingField"'),html.indexOf('id="referenceField"'));
  const texts=[...form.matchAll(/placeholder="([^"]+)"|>([^<>]*[А-Яа-яЁё][^<>]*)</g)].map(([,attribute,text])=>attribute||text);
  assert.ok(texts.length>=6);
  for(const input of [{},{child_name:"Mia"},{child_name:"Mia",greeting_text:"а ".repeat(120)}]){
    try{santa.validate(input);assert.fail("Expected validation to fail");}
    catch(error){texts.push(error.message);}
  }
  texts.push("Фото не нужно — образ Деда Мороза уже готов.","Подарки: 2 из 5","2. Подарок 1","45 сек.");
  assertTranslations(texts);
  assert.match(form,/id="santaScript"[^>]*data-no-i18n/);
});
