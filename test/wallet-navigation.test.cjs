const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const html = readFileSync(join(__dirname, "..", "index.html"), "utf8");

test("the insufficient balance dialog opens the wallet without selecting a pack", () => {
  const source = html.slice(html.indexOf("function insufficientBalanceModal("), html.indexOf("function photoGuideModal("));
  const button = {};
  const calls = [];
  let modal;
  const context = vm.createContext({
    state: { balance: 0 },
    formatTokens: n => String(n),
    openModal: options => { modal = options; },
    closeModal: () => calls.push("close"),
    navigate: view => calls.push(view),
    document: { getElementById: id => id === "quickTopUp" ? button : null },
  });
  vm.runInContext(source + "\ninsufficientBalanceModal(114);", context);
  assert.match(modal.body, /114/);
  assert.match(modal.actions, /Пополнить баланс/);
  assert.equal((modal.actions.match(/<button\b/g) || []).length, 1);
  button.onclick();
  assert.deepEqual(calls, ["close", "wallet"]);
});

test("the custom amount form precedes the package grid in the wallet", () => {
  assert.match(html, /data-view="wallet"[^>]*>[^]*?id="customTokenForm"[^]*?id="packageGrid"[^]*?<\/section>/);
  const wallet = html.match(/data-view="wallet"[^>]*>([^]*?)<\/section>/)[1];
  assert.ok(wallet.indexOf('id="customTokenForm"') < wallet.indexOf('id="packageGrid"'));
});
