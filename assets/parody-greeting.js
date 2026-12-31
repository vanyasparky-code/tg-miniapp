(function(root) {
  "use strict";
  // REDAKTOP retail formula at the undiscounted 768P rate of $0.06/s.
  const prices=[32,36,40,44,48,53,57,62,66,70,74,78,82,86,90,94,98,102,106,110,114,118,121,125,128,132,135,138,142,145,149,153,157,161,165,168,172,176,180,183,187];
  const modelMax=15;
  const max=315;
  const prohibited=/(?:голосуй|агитац|на выборах|волеизъявление|(?:^|[^\p{L}])указ(?:а|ом|ы)?(?=$|[^\p{L}])|официально объявляю|чрезвычайное положение|мобилизац|переведите деньги|код из смс|реквизиты|https?:\/\/|www\.|убью|убить|взорв|обстрел|напад|взятк)/iu;
  const seconds=text=>Math.max((text.match(/[А-Яа-яЁё]+|\p{N}+/gu)||[]).length/1.65,text.length/7.5);
  function plan(text){
    const solo=Math.max(5,Math.ceil(seconds(text)+2));
    if(solo<=modelMax)return [{text,duration:solo}];
    const words=text.split(" "),memo=new Map();
    function find(start,left){
      if(start===words.length)return {parts:[],duration:0,breaks:0};
      if(!left)return null;
      const key=start+":"+left;
      if(memo.has(key))return memo.get(key);
      let best=null,part="";
      for(let end=start;end<words.length;end++){
        part+= (part?" ":"")+words[end];
        const duration=Math.max(4,Math.ceil(seconds(part)+1));
        if(duration>modelMax)break;
        const tail=find(end+1,left-1);
        if(!tail||duration+tail.duration>45)continue;
        const breaks=tail.breaks+(tail.parts.length&&!/[.!?…,:;][»”’"')\]]?$/u.test(part)?1:0);
        const next={parts:[{text:part,duration},...tail.parts],duration:duration+tail.duration,breaks};
        if(!best||next.breaks<best.breaks||next.breaks===best.breaks&&next.duration<best.duration)best=next;
      }
      memo.set(key,best);
      return best;
    }
    return find(0,3)?.parts;
  }
  function quote(raw) {
    if(typeof raw!=="string"||raw.length>max)return {error:"length"};
    const text=raw.normalize("NFC").trim().replace(/\s+/gu," ");
    if(!text)return {error:"empty"};
    if(prohibited.test(text))return {error:"prohibited"};
    if(!/[А-Яа-яЁё]/u.test(text)||!/^[А-Яа-яЁё\p{N}\p{P} ]+$/u.test(text))return {error:"format"};
    const parts=plan(text);
    if(!parts)return {error:"duration"};
    const duration=parts.reduce((sum,part)=>sum+part.duration,0);
    return {duration,tokens:prices[duration-5],parts};
  }
  const api={quote,max,prices,modelMax};
  if(typeof module==="object")module.exports=api;
  else root.RedaktopParody=api;
})(globalThis);
