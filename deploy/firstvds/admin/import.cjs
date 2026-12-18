function parseModelDoc(source){
  const fail=message=>{throw Error(message)};
  const text=source.trim().replace(/\r/g,"");
  if(!text||text.length>300000)fail("Вставьте документацию одной модели до 300 000 символов.");
  let name,path,category,schema,pricing;
  if(text.startsWith("{")){
    let doc;
    try{doc=JSON.parse(text)}catch{fail("Ошибка в JSON документации.")}
    name=doc.name||doc.title;
    path=doc.model_id||doc.endpoint;
    category=doc.category;
    schema=doc.input_schema||doc.input;
    pricing=doc.pricing;
  }else{
    const plain=text.replace(/[*`]/g,"");
    const field=key=>plain.match(new RegExp("^\\s*(?:-\\s*)?"+key+"\\s*:\\s*(\\S+)","im"))?.[1];
    if((plain.match(/^\s*-?\s*Model ID\s*:/gim)||[]).length>1)fail("Вставляйте по одному режиму за раз.");
    name=plain.match(/^#\s+(.+)$/m)?.[1];
    path=field("Model ID")||field("Endpoint");
    const endpoint=field("Endpoint");
    if(endpoint&&endpoint!==path&&endpoint!=="https://api.higgsfield.ai/"+path)fail("Endpoint и Model ID не совпадают.");
    category=field("Category");
    pricing=plain.split(/^## Pricing\s*$/im)[1]?.split(/^## /m)[0];
    const blocks=[...text.matchAll(/^#{1,5}\s+Input JSON Schema\s+```(?:json)?\s*([\s\S]*?)```/gim)];
    if(blocks.length!==1)fail("Нужен раздел Input JSON Schema одной модели Higgsfield.");
    try{schema=JSON.parse(blocks[0][1])}catch{fail("Схема Input JSON Schema обрезана или содержит ошибку.")}
  }
  if(typeof name!=="string"||!name.trim()||name.length>70||/[<>]/.test(name))fail("Не найдено корректное название модели.");
  if(typeof path!=="string")fail("Не найден Model ID.");
  path=path.replace(/^https:\/\/api\.higgsfield\.ai\//,"");
  if(!/^[a-z0-9_-]+(?:\/[a-z0-9_.-]+)+$/i.test(path)||path.split("/").some(part=>/^\.+$/.test(part)))fail("Нужен путь модели Higgsfield.");
  const p=schema?.properties;
  if(!p||!p.prompt||p.prompt.type!=="string")fail("Требуется схема с текстовым полем prompt.");
  const type=String(category||path.split("/").pop()).toLowerCase().replace(/[-_ ]/g,"").replace("to","2");
  if(!/^(text|image|video|reference|audio)2(image|video)$/.test(type))fail("Неизвестный тип генерации.");
  if(type.endsWith("video")&&(p.video_url||p.video_urls||p.audio_urls||p.audio_url||p.image_urls?.maxItems>1)){
    const required=schema.required||[];
    const fields=["image_urls","video_urls","video_url","audio_urls","audio_url"];
    const unsupported=required.filter(k=>![...fields,"prompt","duration","resolution","aspect_ratio","generate_audio"].includes(k));
    if(unsupported.length)fail("Не поддерживаются обязательные поля: "+unsupported.join(", "));
    if(p.video_url&&p.video_urls||p.audio_url&&p.audio_urls||p.image_url||schema.oneOf||schema.allOf||schema.anyOf||schema.else)fail("Неоднозначная схема входных файлов.");
    const condition=schema.if?.not?.anyOf;
    if(schema.if&&!(condition?.length===2&&["image_urls","video_urls"].every(k=>condition.some(x=>x.required?.length===1&&x.required[0]===k))&&schema.then?.required?.join()==="audio_urls"&&p.audio_urls&&p.image_urls&&p.video_urls))fail("Неизвестные условия для файлов.");
    const media={any:Boolean(schema.if),sound:Boolean(p.generate_audio),billing:/input video|input seconds/i.test(String(pricing))?"total":"output"};
    for(const [name,key,cap] of [["images","image_urls",50],["videos",p.video_url?"video_url":"video_urls",10],["audio",p.audio_url?"audio_url":"audio_urls",10]]){
      const field=p[key],single=key.endsWith("_url");
      if(field&&(single?field.type!=="string":field.type!=="array"||field.items?.type!=="string"))fail("Неизвестный формат "+key);
      if(!field&&required.includes(key))fail("Нет описания "+key);
      const min=field?Math.max(1,field.minItems??1):0,max=field?Math.min(cap,single?1:field.maxItems??cap):0;
      if(!Number.isInteger(max)||!Number.isInteger(min)||max<min)fail("Недопустимый лимит "+key);
      media[name]={key,min,max,required:required.includes(key)};
    }
    const d=p.duration;
    const edit=(d?.const??d?.default)===-1;
    if(edit&&(!media.videos.required||!p.video_url))fail("Монтаж требует одно исходное видео.");
    const duration=edit?-1:d?.const??d?.default??d?.enum?.[0]??Math.max(5,d?.minimum??2);
    if(!d||!["integer","number"].includes(d.type)||!Number.isInteger(duration)||!edit&&(duration<2||duration>45||duration<d.minimum||duration>d.maximum||d.enum&&!d.enum.includes(duration)))fail("Не поддерживается длительность модели.");
    media.edit=edit;
    const mode=edit?"Монтаж":/extend/.test(path)?"Продолжение":p.video_url?"Видео":"Референсы";
    return {label:name.trim(),path,kind:"video",image:"",mode,media,duration,sendDuration:true,
      resolution:choice("resolution",["480p","720p","1080p","4k"]),ratio:choice("aspect_ratio",["16:9","9:16","1:1","4:3","3:4","21:9"]),
      unit:/per second|\/sec\b|за секунду/i.test(String(pricing))?"second":"fixed"};
  }
  if(type.startsWith("video")||type.startsWith("audio")||type.startsWith("reference"))fail("Не найдены поддерживаемые входные поля.");
  const kind=type.endsWith("video")?"video":"photo";
  const required=schema.required||[];
  const images=["image_url","image_urls","start_image_url","input_image"].filter(k=>Object.hasOwn(p,k));
  const image=images.find(k=>required.includes(k))||(type.startsWith("image")?images[0]:"")||"";
  if(type.startsWith("image")&&!image)fail("Не найден поддерживаемый вход для фото.");
  if(image&&(image==="image_urls"?p[image].type!=="array"||p[image].minItems>1:p[image].type!=="string"))fail("Нужен другой формат изображения.");
  const unknown=required.filter(k=>!["prompt",image,"resolution","aspect_ratio",...(kind==="video"?["duration"]:[])].includes(k));
  if(unknown.length)fail("Не поддерживаются обязательные поля: "+unknown.join(", "));
  if(schema.oneOf||schema.allOf||schema.anyOf||schema.else||schema.if&&!(schema.if.not?.required?.length===1&&schema.if.not.required[0]===image))fail("Сложные условия параметров требуют ручной проверки.");
  function choice(key,options){
    const spec=p[key];
    if(!spec)return "";
    const value=spec.const??spec.default??spec.enum?.[0];
    if(!schema.required?.includes(key)&&(value==null||value==="auto"))return "";
    if(!options.includes(value)||spec.enum&&!spec.enum.includes(value))fail("Неподдерживаемое значение "+key+": "+value);
    return value;
  }
  const d=p.duration;
  const duration=kind==="photo"?0:d?.const??d?.default??d?.enum?.[0]??Math.max(4,d?.minimum??5);
  if(kind==="video"&&(!Number.isInteger(duration)||duration<4||duration>30||duration<d?.minimum||duration>d?.maximum||d?.enum&&!d.enum.includes(duration)||d?.type&&!["integer","number"].includes(d.type)))fail("Нужна числовая длительность от 4 до 30 секунд.");
  const unit=kind==="video"&&/per second|\/sec\b|за секунду/i.test(String(pricing))?"second":"fixed";
  if(unit==="second"&&!d)fail("Для посекундной цены нужна известная длительность.");
  return {label:name.trim(),path,kind,image,mode:image?"Изображение":"Текст",unit,duration,
    sendDuration:kind==="video"&&Boolean(d),resolution:choice("resolution",["480p","720p","1080p","1k","2k","4k"]),
    ratio:choice("aspect_ratio",["16:9","9:16","1:1","4:3","3:4","21:9"])};
}
if(typeof module!=="undefined")module.exports=parseModelDoc;
