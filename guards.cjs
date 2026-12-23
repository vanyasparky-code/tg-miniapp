const invalid = () => Object.assign(new Error("Invalid request"), {statusCode:400});
function checkBody(body, {allowTokenQuantity = false} = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid();
  for (const key of Object.keys(body)) {
    if (allowTokenQuantity && body.package_id === "custom" && key === "tokens") continue;
    if (/^(quantity|qty|count|amount|amount_rub|price|price_rub|price_tokens|tokens|balance_tokens|discount|coupon|promo_?code|role|admin|is_admin|paid|app_user_id|auth_user_id|telegram_user_id|user_id)$/i.test(key)) throw invalid();
  }
  return body;
}
function starsMatch(order, payment) {
  return !order.paid && order.status==="video_ready_locked" && payment.currency==="XTR" &&
    Number.isSafeInteger(payment.total_amount) && payment.total_amount>0 &&
    payment.total_amount===Number(order.price_stars);
}
function exactAmount(value,expected) {
  return /^\d{1,12}(?:\.\d{1,2}0*)?$/.test(String(value)) && Number(value)>0 && Number(value)===Number(expected);
}
async function checkImage(url,limit,sharp) {
  const res = await fetch(url,{redirect:"error",signal:AbortSignal.timeout(25000)});
  if(!res.ok || !res.body || Number(res.headers.get("content-length"))>limit) {
    await res.body?.cancel();
    throw invalid();
  }
  const chunks=[];
  let bytes=0;
  for await(const chunk of res.body){
    bytes+=chunk.length;
    if(bytes>limit) throw invalid();
    chunks.push(chunk);
  }
  const data=Buffer.concat(chunks);
  const kind=data.subarray(0,3).toString("hex")==="ffd8ff"?"jpeg":
    data.subarray(0,8).toString("hex")==="89504e470d0a1a0a"?"png":
    data.toString("ascii",0,4)==="RIFF"&&data.toString("ascii",8,12)==="WEBP"?"webp":null;
  if(!kind || res.headers.get("content-type")?.split(";")[0]!=="image/"+kind) throw invalid();
  try {
    const image=sharp(data,{limitInputPixels:40000000,failOn:"warning"});
    const meta=await image.metadata();
    if(meta.format!==kind||meta.pages>1)throw invalid();
    await image.resize(64,64,{fit:"inside"}).toBuffer();
    const rotated = meta.orientation >= 5 && meta.orientation <= 8;
    return {width: rotated ? meta.height : meta.width, height: rotated ? meta.width : meta.height};
  } catch {throw invalid()}
}
module.exports={checkBody,starsMatch,exactAmount,checkImage};
