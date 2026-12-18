const videoFamilies = {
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
  const group=config.registered?"api:"+config.label:config.wan?"Happy Wan":config.seedance?"Seedance "+config.version:"Genjutsu";
  const modes=config.registered?groups.get(config.label):video?videoFamilies[group]:{};
  document.getElementById("workflowField").hidden=!config.registered&&Object.keys(modes).length<2;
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
    choose(name.startsWith("api:")?Object.keys(registeredFamilies[state.customType].get(name.slice(4)))[0]:state.customType==="video"?Object.keys(videoFamilies[name])[0]:name);
    if(state.customType==="video"||name.startsWith("api:"))advanced.open=true;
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
  document.getElementById("customGenerateButton").innerHTML = '<i data-lucide="sparkles"></i><span>Сгенерировать</span>';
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
  media.hidden = !custom || !(config?.genjutsu || config?.allowsVideo || config?.maxImages || config?.clips || config?.sounds);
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
  generate.disabled = !supported || !document.getElementById("customPrompt").value.trim() || Boolean(state.customSubmitting) || state.measuringWan;
  generate.title = !supported ? "Фото-модель будет подключена следующим этапом" : "";
}

function mountComposer(view) {
  if (view === "home" || view === "create") {
    document.getElementById(view === "home" ? "homeComposer" : "createMount").append(document.getElementById("createLayout"));
  }
}
