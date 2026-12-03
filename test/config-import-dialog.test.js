import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../src/ui/config-import-dialog.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace('export function', 'function');
function fixture(onImport = async () => false) {
  const node = () => ({ handlers: {}, dataset: {}, value: '', open: false, disabled: false,
    addEventListener(type, fn) { this.handlers[type] = fn; }, setAttribute() {}, focus() {},
    click() {}, showModal() { this.open = true; },
    close() { this.open = false; this.handlers.close?.(); }, remove() { this.removed = true; } });
  const nodes = Object.fromEntries(['.close-import', 'form', 'textarea', 'input[type="file"]', '.choose-config-file', '.config-file-name', '[role="status"]', '.append-import', '.replace-import'].map(key => [key, node()]));
  nodes['.append-import'].value = 'append';
  nodes['.replace-import'].value = 'replace';
  const dialog = node();
  dialog.querySelector = selector => nodes[selector];
  const context = vm.createContext({ document: { createElement: () => dialog, body: { append() {} } }, t: text => text, applyI18n() {} });
  vm.runInContext(source, context);
  context.openConfigImportDialog(onImport);
  return { ...nodes, dialog };
}

test('文件先载入预览，修改内容后清除文件来源；追加和替换复用同一表单', async () => {
  let approved = false, calls = 0;
  const f = fixture(async event => { calls++; assert.equal(event.currentTarget, f.form); assert.equal(event.submitter.value, approved ? 'append' : 'replace'); return approved; });
  assert.equal(f['.append-import'].value, 'append');
  const file = f['input[type="file"]'];
  file.files = [{ name: 'backup.json', async text() { return '{"schemaVersion":2,"rules":[]}'; } }];
  await file.handlers.change();
  assert.equal(calls, 0, '选择文件不会直接写入配置');
  assert.equal(f.textarea.value, '{"schemaVersion":2,"rules":[]}');
  assert.equal(f.form.dataset.importLabel, 'backup.json');
  f.textarea.handlers.input();
  assert.equal(f.form.dataset.importLabel, undefined);
  assert.match(f.dialog.innerHTML, /class="primary append-import"/);
  assert.equal(f['.replace-import'].value, 'replace');
  const event = { preventDefault() {}, currentTarget: f.form, submitter: f['.replace-import'] };
  await f.form.handlers.submit(event);
  assert.equal(f.dialog.open, true, '校验失败或取消确认时保留弹框');
  approved = true;
  event.submitter = f['.append-import'];
  await f.form.handlers.submit(event);
  assert.equal(f.dialog.open, false);
  assert.equal(f.dialog.removed, true);
});

test('读取文件期间禁止导入，读取失败保留原文，关闭后不再应用晚到的文件内容', async () => {
  let calls = 0, resolve;
  const f = fixture(async () => { calls++; });
  const file = f['input[type="file"]'];
  f.textarea.value = 'original';
  file.files = [{ name: 'slow.json', text: () => new Promise(done => { resolve = done; }) }];
  const reading = file.handlers.change();
  assert.equal(f['.append-import'].disabled, true);
  assert.equal(f['.replace-import'].disabled, true);
  await f.form.handlers.submit({ preventDefault() {} });
  assert.equal(calls, 0);
  f.dialog.close();
  resolve('new data'); await reading;
  assert.equal(f.textarea.value, 'original');
  const failed = fixture();
  failed.textarea.value = 'draft';
  failed['input[type="file"]'].files = [{ text: async () => { throw new Error('read failed'); } }];
  await failed['input[type="file"]'].handlers.change();
  assert.equal(failed.textarea.value, 'draft');
  assert.equal(failed['[role="status"]'].className, 'status error');
  assert.equal(failed['.append-import'].disabled, false);
});
