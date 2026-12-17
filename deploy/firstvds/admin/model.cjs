function validate(c){
  if(!c||typeof c.label!=="string"||!c.label.trim()||c.label.length>70||/[<>]/.test(c.label))return "Укажите название";
  if(typeof c.path!=="string"||c.path.length>180||!/^[-a-zA-Z0-9_]+(?:\/[-a-zA-Z0-9_.]+)+$/.test(c.path)||c.path.split("/").some(part=>/^\.+$/.test(part)))return "Нужен путь модели Higgsfield, без домена и параметров";
  if(!["photo","video"].includes(c.kind)||!["fixed","second"].includes(c.unit)||!["","image_url","image_urls","start_image_url","input_image"].includes(c.image))return "Проверьте тип модели и вход";
  if(!(c.cost>=0.000001&&c.cost<=1000&&Number.isFinite(c.cost))||Number(c.cost.toFixed(6))!==c.cost)return "Цена от 0.000001 до 1000 USD";
  if(c.kind==="photo"&&(c.unit!=="fixed"||c.duration!==0))return "Для фото укажите цену за результат";
  if(c.kind==="video"&&(!Number.isInteger(c.duration)||c.duration<4||c.duration>30))return "Длительность от 4 до 30 секунд";
  if(!["","480p","720p","1080p","1k","2k","4k"].includes(c.resolution)||!["","16:9","9:16","1:1","4:3","3:4","21:9"].includes(c.ratio)||typeof c.sendDuration!=="boolean")return "Проверьте параметры";
  if(typeof c.mode!=="string"||!c.mode.trim()||c.mode.length>80||/[<>]/.test(c.mode))return "Укажите режим";
  if(Object.keys(c).some(k=>!"label mode path kind unit cost image duration sendDuration resolution ratio".split(" ").includes(k)))return "Неизвестный параметр";
}
function cost(c){return Number((c.cost*(c.unit==="second"?c.duration:1)).toFixed(6))}
function payload(c,prompt,images){
  const body={prompt};
  if(c.image)body[c.image]=c.image==="image_urls"?images:images[0];
  if(c.kind==="video"&&c.sendDuration)body.duration=c.duration;
  if(c.resolution)body.resolution=c.resolution;
  if(c.ratio)body.aspect_ratio=c.ratio;
  return body;
}
module.exports={validate,cost,payload};
