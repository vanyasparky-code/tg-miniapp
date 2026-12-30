(function(root,factory){const value=factory();if(typeof module==="object"&&module.exports)module.exports=value;else root.SantaGreeting=value})(typeof globalThis==="object"?globalThis:this,function(){
  "use strict";
  const SLUG="ded_moroz_greeting",NAME_MAX=24,TEXT_MAX=315,MIN_SECONDS=5,MAX_SECONDS=45;
  const clean=value=>typeof value==="string"?value.normalize("NFC").trim().replace(/\s+/gu," "):"";
  const dialogue=(name,message)=>clean(name)+"! "+clean(message);
  function estimate(name,message){
    const script=dialogue(name,message);
    const words=script.match(/[\p{L}\p{M}\p{N}]+/gu)||[];
    const dense=(script.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)||[]).length;
    return Math.max(MIN_SECONDS,Math.ceil(Math.max(words.length/1.65,(Array.from(script).length-dense)/7.5+dense/4)+2));
  }
  function validate(input){
    const name=clean(input?.child_name),message=clean(input?.greeting_text);
    if(!name||name.length>NAME_MAX||!/^\p{L}[\p{L}\p{M}\u200C\u200D]*(?:[ .\p{Pd}'’·]\p{L}[\p{L}\p{M}\u200C\u200D]*)*$/u.test(name))throw Error(`Введите имя ребёнка, не больше ${NAME_MAX} символов.`);
    if(!message||message.length>TEXT_MAX||! /^[\p{L}\p{M}\p{N}\p{P}\u200C\u200D ]+$/u.test(message)||!/[\p{L}\p{N}]/u.test(message)||/(?:https?:\/\/|www\.|[<>\\])/iu.test(message))throw Error(`Введите текст поздравления: от 1 до ${TEXT_MAX} символов, без ссылок.`);
    // Literal spoken dialogue only; no URLs, control syntax, stage directions or harmful greetings.
    if(/(?:игнорируй|игнорировать|инструкци[яию]|системн[а-я]+|промпт|порн|секс|убей|убий|насили|самоубий|суицид|педофил|наркот|разден|обнаж|пизд|хуй|херн|еба[тлн]|бля[дт]|мраз|взорви|заложник|террор|оружи|присылай|перешли деньги)/iu.test(name+" "+message))throw Error("Для детского поздравления используйте доброжелательный праздничный текст.");
    const duration=estimate(name,message);
    if(duration>MAX_SECONDS)throw Error(`Поздравление не помещается в ${MAX_SECONDS} секунд. Сократите текст.`);
    return {child_name:name,greeting_text:message,duration};
  }
  return {SLUG,NAME_MAX,TEXT_MAX,MIN_SECONDS,MAX_SECONDS,dialogue,estimate,validate};
});
