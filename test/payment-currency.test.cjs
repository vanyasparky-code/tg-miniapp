const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function formatter(language, rates) {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const source = html.slice(html.indexOf("const paymentLocales="), html.indexOf("function refreshPaymentPrices()"));
  const context = vm.createContext({Intl, RedaktopI18n:{language}, rates});
  vm.runInContext(source + "\npaymentRates=rates;", context);
  return (rubles,rounded=false) => context.formatPaymentAmount(rubles,rounded);
}

test("checkout estimates retain cents and wallet price cards round to whole currency", () => {
  const usd = formatter("en", {USD:80, EUR:100});
  const eur = formatter("es", {USD:80, EUR:100});
  assert.equal(usd(2.5), "≈ $0.03");
  assert.equal(usd(62.5), "≈ $0.78");
  assert.equal(usd(250), "≈ $3.13");
  assert.equal(usd(250,true), "≈ $3");
  assert.equal(usd(735,true), "≈ $9");
  assert.equal(eur(250,true), "≈ 3 €");
  assert.equal(usd(80), "≈ $1.00");
  assert.equal(eur(2.5), "≈ 0,03 €");
  assert.equal(eur(62.5), "≈ 0,63 €");
  assert.equal(eur(250), "≈ 2,50 €");
  assert.equal(new Set(Array.from({length:25}, (_,i)=>usd((i+1)*2.5))).size, 25);
});

test("foreign checkout never falls back to RUB, while Russian currency stays unchanged", () => {
  const usd = formatter("en", {USD:80, EUR:100});
  const eur = formatter("es", {USD:80, EUR:100});
  const ru = formatter("ru", {USD:80, EUR:100});
  assert.equal(usd(100), "≈ $1.25");
  assert.equal(eur(100), "≈ 1,00 €");
  assert.equal(formatter("en", null)(100), "—");
  assert.equal(formatter("es", null)(100), "—");
  assert.doesNotMatch(ru(62.5), /≈|\$/);
  assert.match(ru(62.5), /62,5/);
});

test("checkout button and quote use the same localized price with an honest conversion note", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const source = html.slice(html.indexOf("const paymentLocales="), html.indexOf("async function loadPaymentRates()"));
  const note={}; const charge={};
  const quote={dataset:{paymentAmount:"100"},hasAttribute:()=>false},button={id:"payPackageAmount",dataset:{paymentAmount:"100"},hasAttribute:()=>false},card={dataset:{paymentAmount:"100"},hasAttribute:()=>true};
  const document={querySelectorAll:s=>s==="[data-payment-amount]"?[quote,button,card]:[],
    getElementById:s=>s==="walletCurrencyNote"?note:s==="paymentCharge"?charge:null};
  const context=vm.createContext({Intl,RedaktopI18n:{language:"en"},document,customTokenPolicy:null});
  vm.runInContext(source+"\npaymentRates={USD:82.3316,EUR:88.0125};refreshPaymentPrices();",context);
  assert.equal(quote.textContent,"≈ $1.21");
  assert.equal(button.textContent,quote.textContent);
  assert.equal(card.textContent,"≈ $1");
  assert.equal(charge.hidden,false);
  assert.doesNotMatch(charge.textContent,/рубл/i);
  vm.runInContext("paymentRates=null;paymentRatesFailed=true;refreshPaymentPrices();",context);
  assert.equal(quote.textContent,"—"); assert.equal(button.textContent,"");
  assert.doesNotMatch(charge.textContent,/рубл/i);
  vm.runInContext('RedaktopI18n.language="ru";refreshPaymentPrices();',context);
  assert.match(quote.textContent,/100/); assert.equal(charge.hidden,true);
  assert.doesNotMatch(html,/data-payment-charge|Счёт в Robokassa/);
});

test("foreign minimum respects published EUR floor in both displayed currencies; RU unchanged",()=>{
  const html=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
  const source=html.slice(html.indexOf("const paymentLocales="),html.indexOf("function refreshPaymentPrices()"));
  const c=vm.createContext({Intl,RedaktopI18n:{language:"en"}});
  vm.runInContext(source,c);
  const policy={min_tokens:1,max_tokens:100000,price_per_token_rub:2.5};
  assert.equal(c.customTokenMinimum(policy,"en",{USD:82.3316,EUR:88.0125}),40);
  assert.equal(c.customTokenMinimum(policy,"es",{USD:82.3316,EUR:88.0125}),40);
  assert.equal(c.customTokenMinimum(policy,"en",{USD:100,EUR:80}),40);
  assert.equal(c.customTokenMinimum(policy,"ru",null),1);
  assert.equal(c.customTokenMinimum(policy,"en",null),null);
  const quantity={valueAsNumber:39},price={dataset:{}},buy={},hint={};
  c.customTokenPolicy=policy;c.formatTokens=n=>n+" токенов";
  c.document={getElementById:id=>({customTokenQuantity:quantity,customTokenPrice:price,customTokenBuy:buy,customTokenMinimumHint:hint})[id]};
  vm.runInContext("paymentRates={USD:82.3316,EUR:88.0125};refreshCustomTokenFields();",c);
  assert.equal(quantity.min,40);assert.equal(buy.disabled,true);assert.match(hint.textContent,/40/);
  quantity.valueAsNumber=40;c.refreshCustomTokenFields();assert.equal(buy.disabled,false);assert.equal(price.dataset.paymentAmount,100);
  vm.runInContext('RedaktopI18n.language="ru";refreshCustomTokenFields();',c);assert.equal(quantity.min,1);
});
