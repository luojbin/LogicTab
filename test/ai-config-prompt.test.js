import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConfigPrompt, updatePromptPreference } from '../src/core/ai-config-prompt.js';
import { GROUP_COLORS } from '../src/core/group-colors.js';
import { titleRuleSyntax } from '../src/core/ai-title-rules.js';
import { validateConfig } from '../src/app/store.js';
import { match } from '../src/core/rules.js';
import { normalizeTabGroup } from '../src/core/tab-group.js';

const tab = { title: 'Project "A"', url: 'https://example.org/?account=secret#project', groupId: 7 };
const windows = [
  { windowId: 1, groups: [{ id: 7, title: 'Work', color: 'blue' }], tabs: [tab, { ...tab }] },
  { windowId: 2, groups: [], tabs: [{ ...tab, groupId: null }] }
];

for (const language of ['zh', 'en']) {
  test(`配置提示词保留窗口、群组归属、重复页和完整网址（${language}）`, () => {
    const prompt = buildConfigPrompt(windows, language);
    assert.ok(prompt.includes('LogicTab'));
    assert.ok(!prompt.includes('TabPilot'));
    const blocks = [...prompt.matchAll(/```json\n([\s\S]*?)\n```/g)];
    assert.deepEqual(JSON.parse(blocks[1][1]), { windows });
    const instructions = prompt.slice(0, prompt.indexOf('```json'));
    assert.match(instructions, language === 'zh' ? /等我确认方案后再输出 JSON/ : /confirm the plan before producing JSON/);
    for (const field of ['schemaVersion', 'rules', 'id', 'name', 'patterns', 'tabGroup', 'note', 'highlight', 'titleRule']) {
      assert.ok(instructions.includes(field), field);
    }
    assert.ok(instructions.includes(GROUP_COLORS.join(', ')));
    assert.doesNotMatch(instructions, /配色偏好|高亮偏好|Color preference|Highlight preference/);
  });

  test(`基础示例能通过真实配置校验并匹配路径，需求在最后（${language}）`, () => {
    const prompt = buildConfigPrompt(windows, language);
    assert.ok(prompt.includes('LogicTab'));
    assert.ok(!prompt.includes('TabPilot'));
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
    assert.ok(prompt.includes('https://github.com/luojbin/tab-pilot/blob/master/docs/schema-reference.md'));
    assert.doesNotMatch(prompt, /追加规则组|替换全部配置|append versus replace|Append rule groups|Replace entire configuration|Organize tabs by rules/);
  });

  test(`配色和高亮可独立切换，保留手动脱敏后的内容（${language}）`, () => {
    const base = buildConfigPrompt(windows, language).replaceAll('?account=secret', '') + '\n\nMy notes';
    const toggle = (text, preference, checked) => updatePromptPreference(text, preference, checked, language);
    const color = toggle(base, 'contrast', true);
    const both = toggle(color, 'highlight', true);
    assert.match(color, language === 'zh' ? /生产用 orange、测试用 blue/ : /orange for production and blue for test/);
    assert.match(both, /border\.sides.+banner\.positions/);
    assert.equal(toggle(both, 'highlight', true), both);
    assert.equal(toggle(both, 'highlight', false), color);
    const highlight = toggle(both, 'contrast', false);
    assert.equal(highlight, toggle(base, 'highlight', true));
    assert.doesNotMatch(highlight, /account=secret|配色偏好|Color preference/);
    assert.equal(toggle(highlight, 'highlight', false), base);
  });
}
