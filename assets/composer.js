const videoFamilies = {
  "Muse Video 2.0": {muse_text:"Текст",muse_reference:"Референсы",muse_edit:"Монтаж",muse_extend:"Продолжение"},
  "Wan 3.0 Prime": {wan_prime_text:"Текст",wan_prime_image:"Изображение",wan_prime_reference:"Референсы"},
  "MAGI-2": {magi_text:"Текст",magi_image:"Изображение",magi_reference:"Референсы"},
  "Happy Wan": {wan_text:"Текст",wan_image:"Изображение",wan_reference:"Референсы",wan_edit:"Монтаж",wan_extend:"Продолжение"},
  "Seedance 2.5": {seedance_2_5_text:"Текст", seedance_2_5_image:"Изображение", seedance_2_5_reference:"Референсы", seedance_2_5_edit:"Монтаж"},
  "Seedance 2.0": {seedance_2_reference:"Референсы"},
  Genjutsu: {genjutsu_motion:"Перенос движения", genjutsu_object:"Замена объекта", genjutsu_restyle:"Стилизация"}
};

const registeredFamilies={photo:new Map(),video:new Map()};
async function loadPublishedModels(){
  const response=await fetch(API_BASE_URL+"/api/models",{signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error("Models unavailable");
  const rows=await response.json();
  for(const item of rows){
    const groups=registeredFamilies[item.kind];
    if(!groups.has(item.label))groups.set(item.label,{});
    groups.get(item.label)[item.key]=[item.mode,item.media?.edit?"По исходнику":item.duration?item.duration+" с":"",item.resolution,item.ratio].filter(Boolean).join(" · ");
    const count=Number(item.image);
    CUSTOM_MODELS[item.kind][item.key]={...item,registered:true,minImages:count,maxImages:count,requiresPrompt:true,note:""};
    const m=item.media;
    if(m)Object.assign(CUSTOM_MODELS[item.kind][item.key],{
      wan:true,clips:m.videos.max,sounds:m.audio.max,requiresMedia:m.any,
      minImages:m.images.required?m.images.min:0,maxImages:m.images.max
    });
  }
  if(rows.length)syncModelControls(CUSTOM_MODELS[state.customType],document.getElementById("modelSelect").value);
}
function syncModelControls(models,key) {
  const family=document.getElementById("familySelect");
  const mode=document.getElementById("workflowSelect");
  const config=models[key], video=state.customType==="video";
  const groups=registeredFamilies[state.customType];
  const group=config.registered?"api:"+config.label:config.muse?"Muse Video 2.0":config.prime?"Wan 3.0 Prime":config.magi?"MAGI-2":config.wan?"Happy Wan":config.seedance?"Seedance "+config.version:"Genjutsu";
  const modes=config.registered?groups.get(config.label):video?videoFamilies[group]:{};
  document.getElementById("workflowField").hidden=automatic(config)||!config.registered&&Object.keys(modes).length<2;
  const builtin=video?Object.keys(videoFamilies).map(name=>new Option(name,name))
    :Object.entries(models).filter(([,item])=>!item.registered).map(([id,item])=>new Option(item.label,id));
  family.replaceChildren(...Array.from(groups.keys(),name=>new Option(name,"api:"+name)),...builtin);
  family.value=video||config.registered?group:key;
  mode.replaceChildren(...Object.entries(modes).map(([id,label])=>new Option(label,id)));
  mode.value=key;
}

function prepareComposer() {
  document.querySelectorAll(".sidebar .nav-item").forEach(button=>button.title=button.textContent.trim());
  const form = document.querySelector("#createLayout .form-grid");
  const toolbar = document.createElement("div");
  toolbar.className = "composer-toolbar";
  toolbar.id = "composerToolbar";
  const advanced = document.createElement("details");
  advanced.className = "composer-details";
  advanced.id = "composerAdvanced";
  advanced.innerHTML = '<summary><i data-lucide="sliders-horizontal"></i><span>Настройки</span><i data-lucide="chevron-down"></i></summary><div class="composer-advanced-grid"></div>';
  const media = document.createElement("details");
  media.className = "composer-details";
  media.id = "composerMedia";
  media.innerHTML = '<summary><i data-lucide="paperclip"></i><span>Материалы</span><span id="composerMediaCount"></span><i data-lucide="chevron-down"></i></summary><div class="composer-media-grid"></div>';
  form.prepend(document.getElementById("promptField"),toolbar);
  ["customTypeField","modelField","ratioField","resolutionField","qualityField"].forEach(id => toolbar.append(document.getElementById(id)));
  ["workflowField","durationField","generateAudioField","bitrateField","outputFormatField","presetField"].forEach(id => advanced.lastElementChild.append(document.getElementById(id)));
  const mode=advanced.querySelector("#workflowSelect");
  function choose(key){
    document.getElementById("modelSelect").value=key;
    renderCustomControls();
  }
  document.getElementById("familySelect").onchange=event=>{
    const name=event.target.value;
    clearRefs();
    choose(name.startsWith("api:")?Object.keys(registeredFamilies[state.customType].get(name.slice(4)))[0]:state.customType==="video"?Object.keys(videoFamilies[name])[0]:name);
    advanced.open=!automatic(customModel())&&(state.customType==="video"||name.startsWith("api:"));
  };
  mode.onchange=()=>choose(mode.value);
  ["customVideoField","wanClips","customReferencesField","wanFrame","wanSounds"].forEach(id => media.lastElementChild.append(document.getElementById(id)));
  form.append(media,advanced);
  document.getElementById("wanVideos").onchange=readWanClips;
  document.getElementById("wanAudio").onchange=event=>{
    const max=customModel().media?.audio.max??10;
    if(event.target.files.length>max){event.target.value="";toast("Максимум "+max+" аудиофайлов")}
    updateComposer();
  };
  const footer=document.createElement("div");
  footer.className="composer-footer";
  footer.id="composerFooter";
  footer.append(document.getElementById("customPricingField"),document.getElementById("customAction"));
  form.append(footer);
  setupRefs(form);
  restoreGenerate();
  document.getElementById("durationSelect").setAttribute("aria-label","Длительность");
  document.getElementById("customPrompt").addEventListener("input", updateGenerateAvailability);
  document.addEventListener("change",event=>{
    if(event.target.matches("#customVideoInput,#customImageInput"))requestAnimationFrame(updateComposer);
  });
  document.addEventListener("click",event=>{
    if(event.target.closest("[data-remove-custom-video],[data-remove-custom-image]"))requestAnimationFrame(updateComposer);
  });
  document.getElementById("modalBackdrop").addEventListener("keydown",event=>{
    if(event.key!=="Tab")return;
    const focusable=[...event.currentTarget.querySelectorAll("button,input,select,textarea,a[href]")].filter(element=>!element.disabled&&element.getClientRects().length);
    const first=focusable[0],last=focusable.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
    if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
  });
}

function updateComposer() {
  const custom = state.mode === "custom";
  document.getElementById("composerToolbar").hidden = !custom;
  document.getElementById("composerAdvanced").hidden = !custom;
  const config = customModel();
  const media = document.getElementById("composerMedia");
  document.getElementById("refBox").hidden=!custom||!automatic(config);
  media.hidden = !custom || automatic(config) || !(config?.genjutsu || config?.allowsVideo || config?.maxImages || config?.clips || config?.sounds);
  document.getElementById("wanFrame").hidden=!(config?.wan&&config.workflow==="image"&&state.customImages.length===1);
  const required = config?.requiresVideo || config?.requiresMedia || config?.minImages > 0;
  if (required) media.open = true;
  const count = state.customImages.length + Number(Boolean(state.customVideo)) + (config?.wan?document.getElementById("wanVideos").files.length+document.getElementById("wanAudio").files.length:0);
  document.getElementById("composerMediaCount").textContent = count ? String(count) : "";
  document.querySelectorAll("[data-custom-type]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.customType === state.customType)));
  updateGenerateAvailability();
  document.getElementById("composerFooter").hidden = !custom;
}

function updateGenerateAvailability() {
  const config = customModel();
  const supported = Boolean(config?.registered || config?.seedance || config?.genjutsu || config?.wan);
  const generate = document.getElementById("customGenerateButton");
  generate.disabled = !supported || (!document.getElementById("customPrompt").value.trim()&&!canUseRefsOnly(config)) || Boolean(state.customSubmitting) || state.measuringWan || refsBusy || missingVisual(config);
  generate.title = !supported ? "Фото-модель будет подключена следующим этапом" : "";
}

function mountComposer(view) {
  if (view === "home" || view === "create") {
    document.getElementById(view === "home" ? "homeComposer" : "createMount").append(document.getElementById("createLayout"));
  }
}
let refs=[],refsBusy=false,refRevision=0;
const automatic=c=>Boolean(c?.seedance||c?.wan&&!c.registered);
const canUseRefsOnly=c=>((c?.seedance&&c.workflow==="reference")||(c?.magi&&c.workflow!=="text"))&&refs.length>0;
const refFiles=kind=>refs.filter(r=>r.kind===kind).map(r=>r.file);
const missingVisual=c=>c?.version==="2.0"&&c.seedance&&!refs.some(r=>r.kind!=="audio");
const refSeconds=()=>refs.reduce((sum,r)=>sum+(r.kind==="video"?r.seconds:0),0);
function restoreGenerate(){
  const button=document.getElementById("customGenerateButton");
  button.innerHTML='<span>Сгенерировать</span><i data-lucide="sparkles"></i>';
  button.append(document.getElementById("customPrice"));
}
function clearRefs(){
  refRevision++;
  refsBusy=false;
  for(const r of refs)URL.revokeObjectURL(r.url);
  refs=[];
  drawRefs();
}
function routeRefs(action){
  const c=customModel();
  const base=c.muse?"muse":c.prime?"wan_prime":c.magi?"magi":c.wan?"wan":c.version==="2.0"?"seedance_2":"seedance_2_5";
  const choices=c.muse?museChoices():null;
  const suffix=choices?(choices.includes(action)?action:choices.includes(c.workflow)&&c.workflow!=="text"?c.workflow:choices[0]):action||((c.magi||c.prime)&&refs.length&&refs.length<=2&&refs.every(r=>r.kind==="image")?"image":refs.length||base==="seedance_2"?"reference":"text");
  document.getElementById("modelSelect").value=base+"_"+suffix;
  drawRefs();
  renderCustomControls();
}
function museChoices(){
  if(!refs.length)return ["text"];
  const videos=refFiles("video").length;
  return [...(videos<=5?["reference"]:[]),...(videos===1&&!refFiles("audio").length?["edit"]:[]),...(videos?["extend"]:[])];
}
function drawRefs(){
  const grid=document.getElementById("refGrid"),actions=document.getElementById("refActions");
  const c=customModel();
  grid.replaceChildren();
  actions.replaceChildren();
  document.getElementById("refReset").parentElement.hidden=!refs.length;
  const add=document.createElement("button");
  add.type="button";add.className="refAdd";add.title="Добавить";
  add.innerHTML=refs.length?'<i data-lucide="plus"></i>':'<span><i data-lucide="image"></i><i data-lucide="video"></i><i data-lucide="audio-lines"></i></span><b>Референсы</b><small>Фото · Видео · Аудио</small>';
  add.onclick=()=>document.getElementById("refInput").click();
  grid.append(add);
  refs.forEach((r,i)=>{
    const tile=document.createElement("div");
    tile.className="refTile";tile.title=r.file.name;
    const preview=document.createElement(r.kind==="image"?"img":r.kind);
    preview.src=r.url;
    if(r.kind!=="image"){
      preview.preload="metadata";preview.playsInline=true;
      const play=document.createElement("button");
      play.type="button";play.className="refPlay";
      play.innerHTML=(r.kind==="audio"?'<i data-lucide="audio-lines"></i>':'')+'<span></span>';
      const label=()=>play.lastElementChild.textContent=(preview.paused?"▶ ":"Ⅱ ")+Math.floor(r.seconds/60)+":"+String(Math.floor(r.seconds%60)).padStart(2,"0");
      label();preview.onplay=preview.onpause=label;
      play.onclick=()=>preview.paused?preview.play().catch(()=>toast("Ошибка воспроизведения")):preview.pause();
      tile.append(play);
    }
    const remove=document.createElement("button");
    remove.type="button";remove.className="refRemove";remove.title="Удалить";
    remove.innerHTML='<i data-lucide="x"></i>';
    remove.onclick=()=>{if(refsBusy||state.customSubmitting)return;URL.revokeObjectURL(r.url);refs.splice(i,1);routeRefs()};
    tile.append(preview,remove);grid.append(tile);
    if(c?.muse&&["edit","extend"].includes(c.workflow)&&r===refs.find(item=>item.kind==="video")){
      const badge=document.createElement("span");badge.className="refSource";badge.textContent="Исходник";tile.append(badge);
    }
  });
  if(refs.length&&c.version!=="2.0"){
    const choices=c.muse?museChoices().map(key=>[key,{reference:"Референсы",edit:"Монтаж",extend:"Продолжение"}[key]]):[["reference","Референсы"]];
    if(!c.muse&&refs.length<=2&&refs.every(r=>r.kind==="image"))choices.push(["image","По кадрам"]);
    if(!c.muse&&!c.magi&&!c.prime&&refs.length===1&&refs[0].kind==="video"){
      choices.push(["edit","Монтаж"]);
      if(c.wan)choices.push(["extend","Продолжение"]);
    }
    if(choices.length>1)for(const [key,name] of choices){
      const b=document.createElement("button");b.type="button";b.textContent=name;
      b.setAttribute("aria-pressed",String(c.workflow===key));
      b.onclick=()=>routeRefs(key);actions.append(b);
    }
  }
  icons();
}
async function addRefs(files){
  if(refsBusy||state.customSubmitting||!files.length)return;
  const c=customModel(),rev=++refRevision,pending=[];
  const caps=c.muse?[20,c.workflow==="extend"?6:5,5]:c.magi||c.prime?[10,5,5]:c.wan?[50,10,10]:c.version==="2.0"?[9,3,3]:[30,10,10];
  refsBusy=true;updateGenerateAvailability();
  try{
    for(const file of files){
      const kind=file.type.split("/")[0],index=["image","video","audio"].indexOf(kind);
      if(c.prime&&kind==="audio"&&!["audio/mpeg","audio/wav","audio/x-wav"].includes(file.type))throw Error("Wan 3.0 Prime: аудио MP3 или WAV");
      if(c.prime&&kind!=="audio"&&[...refs,...pending].filter(r=>r.kind!=="audio").length>=10)throw Error("Wan 3.0 Prime: до 10 фото и видео суммарно");
      if(c.magi&&(file.size>(kind==="image"?30:kind==="audio"?15:200)*1048576||kind==="video"&&!["video/mp4","video/quicktime"].includes(file.type)||kind==="audio"&&!["audio/mpeg","audio/wav","audio/x-wav"].includes(file.type)))throw Error("MAGI-2: проверьте формат и размер файла");
      if(index<0||!file.size||file.size>(kind==="image"?64:200)*1048576)throw Error("Проверьте тип и размер файла");
      if([...refs,...pending].filter(r=>r.kind===kind).length>=caps[index])throw Error("Лимит файлов этого типа: "+caps[index]);
      const r={kind,file,url:URL.createObjectURL(file),seconds:0};pending.push(r);
      const el=document.createElement(kind==="image"?"img":kind);
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error("Не удалось прочитать файл")),15000);
        el.onload=el.onloadedmetadata=()=>{clearTimeout(timer);resolve()};
        el.onerror=()=>{clearTimeout(timer);reject(Error("Не удалось прочитать файл"))};
        el.preload="metadata";el.src=r.url;
      });
      if(rev!==refRevision)return;
      if(kind!=="image"){
        r.seconds=el.duration;
        if(!Number.isFinite(r.seconds)||r.seconds<=0)throw Error("Не удалось определить длительность");
        if(c.magi&&(r.seconds<2||r.seconds>30))throw Error("MAGI-2: каждый ролик и аудио от 2 до 30 секунд");
        if(c.muse&&kind==="video"&&(r.seconds<4||r.seconds>30))throw Error("Muse Video 2.0: каждый ролик от 4 до 30 секунд");
      }
    }
    if((c.magi||c.prime)&&["video","audio"].some(kind=>[...refs,...pending].filter(r=>r.kind===kind).reduce((n,r)=>n+r.seconds,0)>30))throw Error("Суммарно до 30 секунд видео и до 30 секунд аудио");
    if(c.muse&&refSeconds()+pending.reduce((n,r)=>n+(r.kind==="video"?r.seconds:0),0)>30)throw Error("Muse Video 2.0: до 30 секунд видео суммарно");
    if(refSeconds()+pending.reduce((n,r)=>n+(r.kind==="video"?r.seconds:0),0)>45)throw Error("Общая длительность видео не должна превышать 45 секунд");
    if(!refs.length&&innerWidth>620)document.getElementById("composerAdvanced").open=true;
    refs.push(...pending.splice(0));routeRefs();
  }catch(e){toast(e.message)}
  finally{
    pending.forEach(r=>URL.revokeObjectURL(r.url));
    if(rev===refRevision){refsBusy=false;updateGenerateAvailability()}
  }
}
function setupRefs(form){
  const box=document.createElement("div");box.id="refBox";
  box.innerHTML='<input hidden multiple type="file" id="refInput" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,audio/mpeg,audio/wav,audio/mp4,.m4a"><button type="button" id="refReset">Сбросить</button><div id="refGrid"></div><div id="refActions"></div>';
  const heading=document.createElement("div");
  heading.className="refHeading";
  heading.innerHTML="<b>Референсы</b>";
  box.prepend(heading);heading.append(box.querySelector("#refReset"));
  form.append(box);
  box.querySelector("input").onchange=e=>{addRefs([...e.target.files]);e.target.value=""};
  box.querySelector("#refReset").onclick=()=>{clearRefs();routeRefs()};
  box.ondragover=e=>{e.preventDefault();box.classList.add("drag")};
  box.ondragleave=()=>box.classList.remove("drag");
  box.ondrop=e=>{e.preventDefault();box.classList.remove("drag");addRefs([...e.dataTransfer.files])};
  drawRefs();
}

function bindUploadDropZones(){
  for(const zone of document.querySelectorAll("label.upload-zone")){
    const input=zone.querySelector('input[type="file"]');
    if(!input)continue;
    const draggingFiles=event=>Array.from(event.dataTransfer?.types||[]).includes("Files");
    zone.addEventListener("dragover",event=>{
      if(!draggingFiles(event))return;
      event.preventDefault();
      event.dataTransfer.dropEffect="copy";
      zone.classList.add("upload-drag");
    });
    zone.addEventListener("dragleave",event=>{
      if(!zone.contains(event.relatedTarget))zone.classList.remove("upload-drag");
    });
    zone.addEventListener("drop",event=>{
      if(!draggingFiles(event))return;
      event.preventDefault();
      event.stopPropagation();
      zone.classList.remove("upload-drag");
      if(input.disabled||zone.closest("[inert]"))return;
      const files=Array.from(event.dataTransfer.files);
      if(!files.length)return;
      const accepts=input.accept.split(",").map(value=>value.trim().toLowerCase()).filter(Boolean);
      if(files.some(file=>!file.size||!accepts.some(type=>type.startsWith(".")?file.name.toLowerCase().endsWith(type):type.endsWith("/*")?file.type.startsWith(type.slice(0,-1)):file.type===type))){
        toast("Недопустимый формат файла");return;
      }
      if(!input.multiple&&files.length!==1){toast("Добавьте один файл");return}
      if(files.some(file=>file.size>(file.type.startsWith("image/")?64:200)*1024*1024)){
        toast("Файл слишком большой");return;
      }
      const transfer=new DataTransfer();
      files.forEach(file=>transfer.items.add(file));
      input.files=transfer.files;
      input.dispatchEvent(new Event("change",{bubbles:true}));
    });
  }
}
