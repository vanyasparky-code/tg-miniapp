const test = require('node:test');
const assert = require('node:assert/strict');
const {retailQuote} = require('../deploy/firstvds/admin/pricing.cjs');

test('sliding markup matches the agreed tiers and never decreases total price', () => {
  for (const [cost, markup] of [[20,1.5],[50,1],[100,.8],[200,.6],[500,.4],[1000,.3],[2000,.3]]) {
    const quote = retailQuote(cost);
    assert.ok(Math.abs(quote.markup-markup)<1e-10);
    assert.ok(quote.rubles>=cost*(1+markup));
  }
  let previous=0;
  for(let cost=0.25;cost<=2000;cost+=0.25) {
    const quote=retailQuote(cost);
    assert.ok(quote.rubles>=previous);
    assert.ok(quote.rubles>=cost+30);
    previous=quote.rubles;
  }
});
