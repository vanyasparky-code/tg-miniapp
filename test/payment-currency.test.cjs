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
  return rubles => context.formatPaymentAmount(rubles);
}

test("foreign currency estimates show cents instead of rounding up to a whole unit", () => {
  const usd = formatter("en", {USD:80, EUR:100});
  const eur = formatter("es", {USD:80, EUR:100});
  assert.equal(usd(2.5), "≈ $0.03");
  assert.equal(usd(62.5), "≈ $0.78");
  assert.equal(usd(250), "≈ $3.13");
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
  const quote={dataset:{paymentAmount:"100"}},button={id:"payPackageAmount",dataset:{paymentAmount:"100"}};
  const document={querySelectorAll:s=>s==="[data-payment-amount]"?[quote,button]:[],
    getElementById:s=>s==="walletCurrencyNote"?note:s==="paymentCharge"?charge:null};
  const context=vm.createContext({Intl,RedaktopI18n:{language:"en"},document});
  vm.runInContext(source+"\npaymentRates={USD:82.3316,EUR:88.0125};refreshPaymentPrices();",context);
  assert.equal(quote.textContent,"≈ $1.21");
  assert.equal(button.textContent,quote.textContent);
  assert.equal(charge.hidden,false);
  assert.doesNotMatch(charge.textContent,/рубл/i);
  vm.runInContext("paymentRates=null;paymentRatesFailed=true;refreshPaymentPrices();",context);
  assert.equal(quote.textContent,"—"); assert.equal(button.textContent,"");
  assert.doesNotMatch(charge.textContent,/рубл/i);
  vm.runInContext('RedaktopI18n.language="ru";refreshPaymentPrices();',context);
  assert.match(quote.textContent,/100/); assert.equal(charge.hidden,true);
  assert.doesNotMatch(html,/data-payment-charge|Счёт в Robokassa/);
});
