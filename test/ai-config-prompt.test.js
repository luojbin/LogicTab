import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConfigPrompt, updatePromptConfig } from '../src/core/ai-config-prompt.js';
import { GROUP_COLORS } from '../src/core/group-colors.js';
import { titleRuleSyntax } from '../src/core/ai-title-rules.js';
import { validateConfig } from '../src/app/store.js';
import { match } from '../src/core/rules.js';
import { normalizeTabGroup } from '../src/core/tab-group.js';

const tab = { title: 'Project "A"', originalTitle: 'A - Project Portal', url: 'https://example.org/?account=secret#project', groupId: 7 };
const windows = [
  { windowId: 1, groups: [{ id: 7, title: 'Work', color: 'blue' }], tabs: [tab, { ...tab }] },
  { windowId: 2, groups: [], tabs: [{ ...tab, groupId: null }] }
];

for (const language of ['zh', 'en']) {
  test(`配置提示词保留窗口、群组归属、重复页和完整网址（${language}）`, () => {
    const prompt = buildConfigPrompt(windows, language);
    assert.ok(prompt.includes('LogicTab'));
    const blocks = [...prompt.matchAll(/```json\n([\s\S]*?)\n```/g)];
    assert.deepEqual(JSON.parse(blocks[1][1]), { windows });
    const instructions = prompt.slice(0, prompt.indexOf('```json'));
    assert.match(instructions, language === 'zh' ? /等我确认方案后再输出 JSON/ : /confirm the plan before producing JSON/);
    for (const field of ['schemaVersion', 'rules', 'id', 'name', 'patterns', 'tabGroup', 'note', 'marker', 'titleRule']) {
      assert.ok(instructions.includes(field), field);
    }
    assert.ok(instructions.includes(GROUP_COLORS.join(', ')));
    assert.deepEqual(instructions.match(/^### [1-4]\. .+$/gm), language === 'zh'
      ? ['### 1. 规则组基本配置与 URL 匹配模式', '### 2. 标签组配置', '### 3. 页内标识配置', '### 4. 重命名规则']
      : ['### 1. Rule group basics and URL patterns', '### 2. Browser tab groups', '### 3. In-page markers', '### 4. Tab renaming']);
    assert.doesNotMatch(prompt, /<existing-config>/);
  });

  test(`基础示例能通过真实配置校验并匹配路径，需求在最后（${language}）`, () => {
    const prompt = buildConfigPrompt(windows, language);
    assert.ok(prompt.includes('LogicTab'));
    const blocks = [...prompt.matchAll(/```json\n([\s\S]*?)\n```/g)];
    assert.equal(blocks.length, 2);
    const example = JSON.parse(blocks[0][1]);
    assert.equal(validateConfig(example).ok, true);
    const rule = example.rules[0];
    assert.equal(normalizeTabGroup(rule).minTabs, 1);
    assert.equal(normalizeTabGroup(rule).strictMode, false);
    assert.equal(match({ id: 1, url: 'https://example.com/projects/demo', windowId: 1 }, example.rules).ruleId, rule.id);
    assert.equal(match({ id: 2, url: 'https://example.com/projects-other', windowId: 1 }, example.rules), null);
    assert.ok(prompt.includes(titleRuleSyntax(language, true)), '保留精简的双源重命名语法');
    assert.ok(prompt.lastIndexOf(language === 'zh' ? '\n\n我的需求：' : '\n\nMy requirements:') > prompt.lastIndexOf('```'));
    assert.ok(prompt.includes(language === 'zh' ? '导入配置…' : 'Import config…'));
    assert.match(prompt, language === 'zh'
      ? /导入配置…。.*默认不会移动已在群组内的标签页.*按规则重新分组/
      : /Import config…. .*leaves already grouped tabs in place by default.*Regroup tabs by rules/);
    assert.doesNotMatch(prompt, /追加规则组|替换全部配置|append versus replace|Append rule groups|Replace entire configuration/);
  });

  test(`现有配置可随开关添加或移除，保留手动脱敏和需求编辑（${language}）`, () => {
    const base = buildConfigPrompt(windows, language).replaceAll('?account=secret', '') + '\n\nMy notes';
    const config = { schemaVersion: 2, groupsFirst: false, rules: [{
      id: 'saved-work', name: 'Work', patterns: ['https://internal.example/*']
    }] };
    const included = updatePromptConfig(base, config, language);
    const blocks = [...included.matchAll(/```json\n([\s\S]*?)\n```/g)];
    assert.equal(blocks.length, 3);
    assert.deepEqual(JSON.parse(blocks.at(-1)[1]), config);
    assert.match(included, language === 'zh' ? /替换全部配置/ : /Replace entire configuration/);
    assert.ok(included.indexOf('</existing-config>') < included.indexOf(language === 'zh' ? '\n\n我的需求：' : '\n\nMy requirements:'));
    assert.doesNotMatch(included, /account=secret/);
    const edited = included.replace('internal.example', 'redacted.example').replace('My notes', 'Updated notes');
    assert.equal(updatePromptConfig(edited, config, language), edited);
    assert.equal(updatePromptConfig(edited, null, language), base.replace('My notes', 'Updated notes'));
  });
}
