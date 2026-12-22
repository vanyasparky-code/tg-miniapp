function retailQuote(costRub, tokenRub = 2.25) {
  if (!Number.isFinite(costRub) || costRub <= 0) throw Error('Invalid cost');
  const tiers = [[20, 1.5], [50, 1], [100, .8], [200, .6], [500, .4], [1000, .3]];
  let markup = tiers[0][1];
  for (let i = 1; i < tiers.length; i++) {
    const [left, high] = tiers[i - 1], [right, low] = tiers[i];
    markup = low;
    if (costRub <= right) {
      markup = high + (low - high) * Math.max(0, (costRub - left) / (right - left));
      break;
    }
  }
  const profit = Math.max(30, costRub * markup);
  const tokens = Math.ceil((costRub + profit) / tokenRub);
  return { tokens, rubles: tokens * tokenRub, markup: profit / costRub };
}
module.exports = { retailQuote };
