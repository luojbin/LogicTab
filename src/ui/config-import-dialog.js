import { applyI18n, t } from './i18n.js';

/** 文件与粘贴共用同一份预览和导入流程。 */
export function openConfigImportDialog(onImport) {
  const dialog = document.createElement('dialog');
  dialog.className = 'ai-title-dialog config-import-dialog';
  dialog.setAttribute('aria-labelledby', 'config-import-heading');
  dialog.innerHTML = `
    <div class="ai-title-header">
      <h2 id="config-import-heading">导入配置</h2>
      <button type="button" class="close-import">关闭</button>
    </div>
    <p class="hint small">选择 JSON 文件，或将 JSON 内容及完整代码块粘贴到下方。</p>
    <form>
      <div class="config-import-source">
        <button type="button" class="choose-config-file">选择 JSON 文件…</button>
        <span class="hint small config-file-name" data-i18n-skip></span>
        <input type="file" accept="application/json,.json" hidden>
      </div>
      <label class="field">配置 JSON
        <textarea rows="12" spellcheck="false" required></textarea>
      </label>
      <label class="field config-import-mode">导入方式
        <select>
          <option value="append">追加规则组</option>
          <option value="replace">替换全部配置</option>
        </select>
      </label>
      <p class="hint small import-mode-hint"></p>
      <div class="status" role="status"></div>
      <div class="ai-title-footer"><button type="submit" class="primary" value="append">追加规则组</button></div>
    </form>`;
  applyI18n(dialog);
  const close = dialog.querySelector('.close-import');
  const form = dialog.querySelector('form');
  const text = dialog.querySelector('textarea');
  const file = dialog.querySelector('input[type="file"]');
  const choose = dialog.querySelector('.choose-config-file');
  const fileName = dialog.querySelector('.config-file-name');
  const mode = dialog.querySelector('select');
  const hint = dialog.querySelector('.import-mode-hint');
  const status = dialog.querySelector('[role="status"]');
  const submit = dialog.querySelector('button[type="submit"]');
  let reading = false, importing = false, sequence = 0;
  const updateMode = () => {
    submit.value = mode.value;
    submit.textContent = t(mode.value === 'replace' ? '替换全部配置' : '追加规则组');
    hint.textContent = t(mode.value === 'replace'
      ? '替换规则组和全局设置。执行前会再次确认。'
      : '仅追加规则组，保留当前全局设置；同名规则组自动改名。');
  };
  const setWorking = () => {
    close.disabled = importing;
    choose.disabled = reading || importing;
    text.disabled = reading || importing;
    mode.disabled = reading || importing;
    submit.disabled = reading || importing;
  };
  choose.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected || reading || importing) return;
    const current = ++sequence;
    reading = true;
    setWorking();
    status.className = 'status';
    status.textContent = t('正在读取文件…');
    try {
      const content = await selected.text();
      if (current !== sequence || !dialog.open) return;
      text.value = content;
      form.dataset.importLabel = selected.name;
      fileName.textContent = selected.name;
      status.textContent = '';
    } catch {
      if (current !== sequence || !dialog.open) return;
      status.className = 'status error';
      status.textContent = t('读取文件失败，请重试。');
    } finally {
      reading = false;
      setWorking();
    }
  });
  text.addEventListener('input', () => {
    delete form.dataset.importLabel;
    fileName.textContent = '';
    status.textContent = '';
  });
  mode.addEventListener('change', updateMode);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (reading || importing) return;
    importing = true;
    setWorking();
    try {
      if (await onImport(event)) dialog.close();
    } catch {
      status.className = 'status error';
      status.textContent = t('导入失败，请重试。');
    } finally {
      importing = false;
      setWorking();
    }
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (importing) event.preventDefault(); });
  dialog.addEventListener('close', () => { ++sequence; dialog.remove(); }, { once: true });
  updateMode();
  document.body.append(dialog);
  dialog.showModal();
  text.focus();
  return dialog;
}
