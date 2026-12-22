const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('template options remain hidden when catalog selects a template in custom mode', () => {
  const source = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
  const fields = Object.fromEntries(['studioVariantField', 'templateOptionsField', 'popstarOptionsField', 'holidayOptionsField', 'templateResolutionField'].map(id => [id, {}]));
  const state = {mode: 'custom', template: null};
  const context = vm.createContext({state, document: {getElementById: id => fields[id]}, hasRapperOutfitOption: () => ['rap_in_car', 'rap_in_studio'].includes(state.template?.slug)});
  vm.runInContext(source.slice(source.indexOf('function syncTemplateOptions()'), source.indexOf('function selectTemplate(')), context);
  for (const [slug, visible] of Object.entries({gift_under_tree: ['holidayOptionsField'], rap_in_studio: ['studioVariantField', 'templateOptionsField'], rap_in_car: ['templateOptionsField'], popstar: ['popstarOptionsField'], tectonic: []})) {
    state.template = {slug};
    for (const mode of ['custom', 'template', 'custom']) {
      state.mode = mode;
      vm.runInContext('syncTemplateOptions()', context);
      for (const [id, field] of Object.entries(fields)) assert.equal(field.hidden, mode === 'custom' || (id==='templateResolutionField'?slug==='gift_under_tree':!visible.includes(id)), `${slug}: ${mode}: ${id}`);
    }
  }
});
