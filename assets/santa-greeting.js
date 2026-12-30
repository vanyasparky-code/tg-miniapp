(function(root,factory){const value=factory();if(typeof module==="object"&&module.exports)module.exports=value;else root.SantaGreeting=value})(typeof globalThis==="object"?globalThis:this,function(){
  "use strict";
  const SLUG="ded_moroz_greeting",NAME_MAX=24,TEXT_MAX=150,MIN_SECONDS=6,MAX_SECONDS=30;
  const clean=value=>typeof value==="string"?value.normalize("NFC").trim().replace(/ +/g," "):"";
  function estimate(name,message){
    const script="Здравствуй, "+name+"! "+message;
    const words=script.match(/[А-Яа-яЁё]+/g)||[];
    return Math.max(MIN_SECONDS,Math.ceil(Math.max(words.length/1.65,script.length/7.5)+2));
  }
  function validate(input){
    const name=clean(input?.child_name),message=clean(input?.greeting_text);
    if(!name||name.length>NAME_MAX||!/^\p{Script=Cyrillic}+(?:[ -]\p{Script=Cyrillic}+)*$/u.test(name))throw Error("Введите имя ребёнка по-русски, не больше 24 букв.");
    if(!message||message.length>TEXT_MAX||! /^[А-Яа-яЁё\u0400-\u045F .,!?:;—–\-]+$/u.test(message)||!/[А-Яа-яЁё]/.test(message))throw Error("Введите поздравление по-русски, от 1 до 150 символов. Числа пишите словами.");
    // Literal spoken dialogue only; no URLs, control syntax, stage directions or harmful greetings.
    if(/(?:игнорируй|игнорировать|инструкци[яию]|системн[а-я]+|промпт|порн|секс|убей|убий|насили|самоубий|суицид|педофил|наркот|разден|обнаж|пизд|хуй|херн|еба[тлн]|бля[дт]|мраз|взорви|заложник|террор|оружи|присылай|перешли деньги)/iu.test(name+" "+message))throw Error("Для детского поздравления используйте доброжелательный праздничный текст.");
    const duration=estimate(name,message);
    if(duration>MAX_SECONDS)throw Error("Поздравление слишком длинное для тридцати секунд. Сократите текст.");
    return {child_name:name,greeting_text:message,duration};
  }
  return {SLUG,NAME_MAX,TEXT_MAX,MIN_SECONDS,MAX_SECONDS,estimate,validate};
});
