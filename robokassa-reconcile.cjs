"use strict";
const crypto = require("node:crypto");
const {exactAmount} = require("./guards.cjs");
const STATUS_URL = "https://auth.robokassa.ru/Merchant/WebService/Service.asmx/OpStateExt";
const DAY = 86_400_000, MAX_AGE = 7 * DAY, GRACE = 90_000, PAGE = 200, MAX_PER_RUN = 5;

// The provider has a documented, small XML response with a default namespace.
// Match only the expected sections and reject ambiguous/malformed values, DTDs,
// entities or markup in fields used to authorize a credit.
function section(xml, tag, optional = false) {
  const matches = [...xml.matchAll(new RegExp("<"+tag+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+tag+">", "g"))];
  if (matches.length !== 1) {
    if (optional && matches.length === 0) return null;
    throw Error("Invalid Robokassa response section");
  }
  return matches[0][1].trim();
}
function textField(xml, name) {
  let value = section(xml, name);
  // OpStateExt wraps custom field names/values in CDATA, even when they
  // are plain ASCII. Unwrap exactly one CDATA node; reject nested markup.
  const cdata = value.match(/^<!\[CDATA\[([^]*?)\]\]>$/);
  if (cdata) value = cdata[1].trim();
  if (!value || /[<>&]/.test(value)) throw Error("Invalid Robokassa response field");
  return value;
}
function verifyStatusResponse(xml, payment, onDiagnostic) {
  if (typeof xml !== "string" || xml.length > 64_000 || /<!DOCTYPE|<!ENTITY/i.test(xml))
    throw Error("Invalid Robokassa response");
  const clean = xml.trim().replace(/^<\?xml[^?]*\?>\s*/, "");
  if (!/^<OperationStateResponse(?:\s[^>]*)?>[\s\S]*<\/OperationStateResponse>$/.test(clean))
    throw Error("Unexpected Robokassa response");
  const root = section(clean, "OperationStateResponse");
  const resultCode = textField(section(root,"Result"),"Code");
  if (resultCode === "3") return null;  // customer has not begun payment
  if (resultCode !== "0") throw Error("Robokassa status request rejected (code " + (/^\d+$/.test(resultCode) ? resultCode : "unknown") + ")");
  const stateCode = textField(section(root,"State"),"Code");
  if (stateCode !== "100") return null;
  const info = section(root,"Info");
  const amount = textField(info,"OutSum");
  const currency = textField(info,"OutCurrLabel");
  if (onDiagnostic && (!/^(RUR|RUB|BNR)$/i.test(currency) || !exactAmount(amount, payment.amount_rub))) {
    // Whitelist only numeric amounts and short currency identifiers, never
    // account numbers, operation keys, user fields, or raw provider XML.
    const safeText = (tag, pattern) => {
      try { const v=textField(info,tag); return pattern.test(v) ? v : "unexpected"; } catch { return "missing"; }
    };
    onDiagnostic({expected:Number(payment.amount_rub),outSum:safeText("OutSum",/^\d+(?:\.\d+)?$/),
      outCurrency:safeText("OutCurrLabel",/^[A-Za-z0-9_]{1,24}$/),
      incSum:safeText("IncSum",/^\d+(?:\.\d+)?$/),incCurrency:safeText("IncCurrLabel",/^[A-Za-z0-9_]{1,24}$/)});
  }
  // BNR is Robokassa's observed settlement label for this merchant's RUB invoice.
  if (!/^(RUR|RUB|BNR)$/i.test(currency) || !exactAmount(amount, payment.amount_rub))
    throw Error("Robokassa status amount/currency mismatch");
  const pluralFields = section(root,"UserFields",true);
  const singularFields = section(root,"UserField",true);
  if ((pluralFields === null) === (singularFields === null)) throw Error("Invalid Robokassa user fields");
  const fields = pluralFields ?? singularFields;
  const custom = Object.create(null);
  const fieldNames = [];
  for (const match of fields.matchAll(/<Field(?:\s[^>]*)?>([\s\S]*?)<\/Field>/g)) {
    let name;
    try { name = textField(match[1],"Name").toLowerCase().replace(/^shp_/,""); }
    catch { const raw=section(match[1],"Name",true); fieldNames.push(raw===null?"name-missing":raw.startsWith("<![CDATA[")?"name-cdata-invalid":raw.includes("&")?"name-entity":"name-invalid"); continue; }
    if (/^[a-z0-9_]{1,32}$/.test(name)) fieldNames.push(name);
    // Providers may also return empty service fields unrelated to the
    // checkout. They must not be interpreted as payment proof.
    if (name !== "paymentid" && name !== "paymenttype") continue;
    if (Object.hasOwn(custom,name)) throw Error("Duplicate Robokassa user field");
    try { custom[name] = textField(match[1],"Value"); }
    catch { custom[name] = null; }
  }
  if (custom.paymentid !== String(payment.id) || custom.paymenttype !== "tokens") {
    if (onDiagnostic) onDiagnostic({userFieldNames:fieldNames,paymentIdMatches:custom.paymentid===String(payment.id),paymentTypeMatches:custom.paymenttype==="tokens"});
    throw Error("Robokassa status payment id/type mismatch");
  }
  return {source:"robokassa_opstateext", state_code:100, OutSum:amount,
    InvId:String(payment.robokassa_inv_id), Shp_paymentId:String(payment.id), Shp_paymentType:"tokens"};
}

async function lookupPaidTokenPayment(payment, config, fetchImpl = fetch, onDiagnostic) {
  if (config.isTest || payment.status !== "pending") return null;
  const invId = String(payment.robokassa_inv_id || "");
  if (!/^\d{1,20}$/.test(invId)) throw Error("Invalid Robokassa invoice id");
  const signature = crypto.createHash(config.hashAlgorithm)
    .update(config.merchantLogin+":"+invId+":"+config.password2).digest("hex");
  const url = new URL(STATUS_URL);
  url.search = new URLSearchParams({MerchantLogin:config.merchantLogin, InvoiceID:invId, Signature:signature});
  // No redirect and no URL/body logging: the request contains a signature and
  // the response may contain payment instrument or buyer data.
  const response = await fetchImpl(url, {redirect:"error", signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw Error("Robokassa status HTTP "+response.status);
  if (!response.body) throw Error("Empty Robokassa response");
  const chunks=[]; let size=0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 64_000) throw Error("Robokassa response too large");
    chunks.push(Buffer.from(chunk));
  }
  return verifyStatusResponse(Buffer.concat(chunks).toString("utf8"),payment,onDiagnostic);
}

function createTokenPaymentReconciler({listPending,lookup,complete,isTest,log=()=>{},now=Date.now}) {
  let running=false, offset=0;
  const checked=new Map();
  return async function reconcile() {
    if (running) return;
    running=true;
    try {
      if (isTest()) return;
      const t=now();
      for (const [id,v] of checked) if (t-v.checkedAt>MAX_AGE) checked.delete(id);
      const rows=await listPending(offset,offset+PAGE-1,new Date(t-MAX_AGE).toISOString(),new Date(t-GRACE).toISOString());
      offset=rows.length===PAGE ? offset+PAGE : 0;
      const due=rows.filter(p=>p.status==="pending" && p.robokassa_inv_id &&
        t-Date.parse(p.created_at)>=GRACE &&
        (!checked.has(p.id)||checked.get(p.id).next<=t))
        .sort((a,b)=>(checked.get(a.id)?.next||0)-(checked.get(b.id)?.next||0)).slice(0,MAX_PER_RUN);
      for (const p of due) {
        const age=t-Date.parse(p.created_at);
        const delay=age<30*60_000?60_000:age<DAY?10*60_000:60*60_000;
        checked.set(p.id,{checkedAt:t,next:t+delay});
      }
      await Promise.all(due.map(async p=>{
        try {
          const proof=await lookup(p);
          if (!proof) return;
          await complete(p,proof);
          log("Robokassa pending token payment reconciled",{paymentId:p.id,invoiceId:p.robokassa_inv_id});
        } catch(e) {
          // Network errors may include a URL/signature in their cause; never log it.
          log("Robokassa token reconciliation failed",{paymentId:p.id,
            reason:e.message?.startsWith("Robokassa status")||e.message?.startsWith("Invalid Robokassa")
              ? e.message : "verification or credit error"});
        }
      }));
    } catch(e) {
      log("Robokassa token reconciliation unavailable",{reason:"configuration or database error"});
    } finally { running=false; }
  };
}
module.exports={verifyStatusResponse,lookupPaidTokenPayment,createTokenPaymentReconciler};
