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
  return (rubles, charge=false) => context.formatPaymentAmount(rubles, charge);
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

test("actual charge and unavailable rates remain in rubles", () => {
  const usd = formatter("en", {USD:80, EUR:100});
  const ru = formatter("ru", {USD:80, EUR:100});
  assert.equal(usd(62.5, true), formatter("en", null)(62.5));
  assert.doesNotMatch(usd(62.5, true), /≈|\$/);
  assert.doesNotMatch(ru(62.5), /≈|\$/);
  assert.match(ru(62.5), /62,5/);
});
