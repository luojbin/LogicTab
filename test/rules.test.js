import test from 'node:test';
import assert from 'node:assert/strict';

import {
  match,
  explain,
  globToRegExp,
  minTabsOf,
  normalizeRules,
  rulePatterns,
  matchedPatternOf,
  hostHasPort,
  expandPattern,
  expandPatterns,
  DEFAULT_MIN_TABS
} from '../src/core/rules.js';

function tab(id, url, windowId = 1) {
  return { id, url, windowId, groupId: -1 };
}

function rule(id, patterns, extra) {
  return {
    id,
    enabled: true,
    name: id,
    color: 'blue',
    tabGroup: { enabled: true, collapsed: false, minTabs: 1 },
    note: '',
    patterns,
    ...(extra || {})
  };
}

const devRule = rule('dev-localhost', ['*://localhost:*/*'], { name: '开发', color: 'green' });
const codeRule = rule('code-github', ['*://*.github.com/*'], {
  name: '代码',
  color: 'blue',
  tabGroup: { minTabs: 3 }
});
const fallbackRule = rule('zz-fallback', ['*://*/*'], { name: '其他', color: 'grey' });

test('globToRegExp：* 通配且匹配任意端口', () => {
  const re = globToRegExp('*://localhost:*/*');
  assert.equal(re.test('http://localhost:3000/app'), true);
  assert.equal(re.test('https://localhost:8443/'), true);
  assert.equal(re.test('http://localhost.evil.com/'), false);
  assert.equal(re.test('https://example.com/'), false);
});

test('globToRegExp：正则元字符按字面量处理', () => {
  const re = globToRegExp('*://example.com/a?b=1');
  assert.equal(re.test('https://example.com/a?b=1'), true);
  assert.equal(re.test('https://example.com/ab=1'), false);
});

test('globToRegExp：主机名 `*.` 前缀同时匹配裸域名与子域名', () => {
  const re = globToRegExp('*://*.github.com/*');
  assert.equal(re.test('https://github.com/'), true);
  assert.equal(re.test('https://github.com/user/repo'), true);
  assert.equal(re.test('https://www.github.com/a'), true);
  assert.equal(re.test('https://a.b.github.com/a'), true);
  assert.equal(re.test('https://notgithub.com/'), false);
  assert.equal(re.test('https://github.com.evil.com/'), false);
});

test('globToRegExp：不带 `*.` 的精确主机只匹配该主机', () => {
  const re = globToRegExp('*://github.com/*');
  assert.equal(re.test('https://github.com/'), true);
  assert.equal(re.test('https://www.github.com/'), false);
});

test('globToRegExp：空模式抛错', () => {
  assert.throws(() => globToRegExp(''), TypeError);
});

test('路径末尾 /* 包含无尾斜杠的路径本身、参数、片段及子路径，保留路径边界', () => {
  const patterns = expandPattern('https://example.com/foo');
  const current = rule('path', patterns);
  for (const path of ['/foo', '/foo/', '/foo/bar', '/foo?x=1', '/foo#section', '/foo?x=1#section', '/foo/bar?q=1']) {
    const url = `https://example.com${path}`;
    assert.equal(globToRegExp(patterns[0]).test(url), true, path);
    assert.equal(match(tab(1, url), [current]).ruleId, 'path');
    assert.equal(matchedPatternOf(current, url), patterns[0]);
  }
  for (const url of ['https://example.com/foobar', 'https://example.com/foo-bar', 'https://example.com/fo', 'https://example.com.evil/foo']) {
    assert.equal(match(tab(1, url), [current]), null, url);
  }
  assert.equal(globToRegExp('https://example.com/foo').test('https://example.com/foo/'), false, '精确路径仍按字面量匹配');
  assert.equal(globToRegExp('https://example.com/foo/*/edit').test('https://example.com/foo/edit'), false, '中间的斜杠不变成可选');
  assert.equal(globToRegExp('https://example.com/foo?next=/*').test('https://example.com/foo?next='), false, '查询参数中的斜杠仍按字面量匹配');
});

test('多路径：同一规则内任意一条匹配即命中', () => {
  const multi = rule('multi', ['*://gitlab.com/*', '*://gitee.com/*', '*://*.github.com/*'], {
    name: '代码'
  });

  assert.equal(match(tab(1, 'https://gitlab.com/a'), [multi], {}).ruleId, 'multi');
  assert.equal(match(tab(2, 'https://gitee.com/b'), [multi], {}).ruleId, 'multi');
  assert.equal(match(tab(3, 'https://gist.github.com/c'), [multi], {}).ruleId, 'multi');
  assert.equal(match(tab(4, 'https://example.com/'), [multi], {}), null);
});

test('matchedPatternOf：返回命中的那条路径', () => {
  const multi = rule('multi', ['*://gitlab.com/*', '*://gitee.com/*']);
  assert.equal(matchedPatternOf(multi, 'https://gitee.com/x'), '*://gitee.com/*');
  assert.equal(matchedPatternOf(multi, 'https://example.com/'), null);
});

test('规则匹配忽略 HTTP(S) 用户信息，保留实际主机、端口、路径及查询', () => {
  const jenkins = rule('jenkins', ['http://192.168.3.92:8080/job/*']);
  assert.equal(match(tab(1, 'http://newtab@192.168.3.92:8080/job/aia-login-page-config/'), [jenkins])?.ruleId, 'jenkins');
  assert.equal(match(tab(1, 'http://newtab@192.168.3.92:8081/job/aia-login-page-config/'), [jenkins]), null);
  assert.equal(match(tab(1, 'http://newtab@192.168.3.92:8080/jobs/'), [jenkins]), null);

  const exact = rule('exact', ['https://example.com/@team?email=user@example.com#@section']);
  assert.equal(matchedPatternOf(exact, 'https://user:p%40ss@example.com/@team?email=user@example.com#@section'), exact.patterns[0]);
  assert.equal(matchedPatternOf(exact, exact.patterns[0]), exact.patterns[0]);
  assert.equal(matchedPatternOf(exact, 'https://example.com@unrelated.test/@team?email=user@example.com#@section'), null);
});

test('rulePatterns：忽略空串与非法项', () => {
  assert.deepEqual(rulePatterns({ patterns: ['*://a/*', '', '   ', null, 3] }), ['*://a/*']);
  assert.deepEqual(rulePatterns({}), []);
  assert.deepEqual(rulePatterns(null), []);
});

test('顺序即优先级：靠前的规则先命中', () => {
  const broad = rule('broad', ['*://localhost:*/*'], { name: '宽泛' });
  const result = match(tab(1, 'http://localhost:3000/'), [devRule, broad], {});
  assert.equal(result.ruleId, 'dev-localhost');

  // 交换顺序后结果随之改变
  const reversed = match(tab(1, 'http://localhost:3000/'), [broad, devRule], {});
  assert.equal(reversed.ruleId, 'broad');
});

test('顺序即优先级：legacy priority 字段不再影响结果', () => {
  const lowFirst = { ...rule('low', ['*://example.com/*']), priority: 1 };
  const highSecond = { ...rule('high', ['*://example.com/*']), priority: 999 };
  assert.equal(match(tab(1, 'https://example.com/'), [lowFirst, highSecond], {}).ruleId, 'low');
});

test('enabled=false 的规则被跳过', () => {
  const disabled = { ...devRule, enabled: false };
  assert.equal(match(tab(1, 'http://localhost:3000/'), [disabled], {}), null);
});

test('没有匹配路径的规则被跳过', () => {
  const broken = rule('broken', []);
  assert.equal(match(tab(1, 'http://localhost:3000/'), [broken, devRule], {}).ruleId, 'dev-localhost');
});

test('match：旧 context.globalEnabled 不再影响规则匹配', () => {
  const result = explain(tab(1, 'http://localhost:3000/'), [devRule], { globalEnabled: false });
  assert.equal(result.matched.ruleId, devRule.id);
});

test('match：无 URL 的标签页不命中', () => {
  const result = explain({ id: 1, windowId: 1 }, [devRule], {});
  assert.equal(result.matched, null);
  assert.match(result.steps[0].note, /尚无 URL/);
});

test('阈值：同一规则标签数不足 minTabs 时不归组', () => {
  const first = tab(1, 'https://www.github.com/a');
  const target = tab(2, 'https://gist.github.com/b');
  const result = explain(target, [codeRule], { tabs: [first, target] });
  assert.equal(result.matched.ruleId, 'code-github');
  assert.equal(result.matched.thresholdMet, false);
  assert.equal(result.steps[0].count, 2);
  assert.equal(result.steps[0].minTabs, 3);
  assert.equal(result.steps[0].thresholdMet, false);
});

test('阈值：达到 minTabs 时归组', () => {
  const tabs = [
    tab(1, 'https://www.github.com/a'),
    tab(2, 'https://gist.github.com/b'),
    tab(3, 'https://api.github.com/c')
  ];
  const result = match(tabs[2], [codeRule], { tabs });
  assert.equal(result.ruleId, 'code-github');
  assert.equal(result.rule.name, '代码');
});

test('阈值：未达成时仍归属首条命中，不尝试后续规则', () => {
  const target = tab(1, 'https://www.github.com/a');
  const result = match(target, [codeRule, fallbackRule], { tabs: [target] });
  assert.equal(result.ruleId, 'code-github');
  assert.equal(result.thresholdMet, false);
});

test('阈值：只统计同一窗口内的标签', () => {
  const otherWindow = tab(9, 'https://other.github.com/z', 2);
  const sameWindow = [
    tab(1, 'https://www.github.com/a', 1),
    tab(2, 'https://gist.github.com/b', 1)
  ];
  const target = tab(3, 'https://api.github.com/c', 1);
  const result = explain(target, [codeRule], { tabs: [...sameWindow, target, otherWindow] });
  assert.equal(result.steps[0].count, 3);
});

test('explain：达成阈值时返回同窗口内命中的标签 id', () => {
  const tabs = [
    tab(1, 'https://www.github.com/a'),
    tab(2, 'https://gist.github.com/b'),
    tab(3, 'https://api.github.com/c'),
    tab(4, 'https://example.com/x'),
    tab(5, 'https://www.github.com/d', 2)
  ];
  const { matched } = explain(tabs[0], [codeRule], { tabs });
  assert.equal(matched.minTabs, 3);
  assert.deepEqual(matched.tabIds.slice().sort((a, b) => a - b), [1, 2, 3]);
});

test('explain：steps 记录命中的具体路径', () => {
  const multi = rule('multi', ['*://gitlab.com/*', '*://gitee.com/*']);
  const { steps } = explain(tab(1, 'https://gitee.com/x'), [multi], {});
  assert.equal(steps[0].pattern, '*://gitee.com/*');
  assert.equal(steps[0].hit, true);
});

test('minTabsOf：缺省与非法值回退到 1', () => {
  assert.equal(minTabsOf({}), DEFAULT_MIN_TABS);
  assert.equal(minTabsOf({ tabGroup: { minTabs: 0 } }), 1);
  assert.equal(minTabsOf({ tabGroup: { minTabs: 2.5 } }), 2);
  assert.equal(minTabsOf({ tabGroup: { minTabs: '3' } }), 3);
  assert.equal(minTabsOf({ tabGroup: { minTabs: 4 } }), 4);
});

test('normalizeRules：保持顺序并过滤不可用规则', () => {
  const rules = [
    rule('first', ['*://a/*']),
    { ...rule('disabled', ['*://b/*']), enabled: false },
    rule('no-pattern', []),
    rule('last', ['*://c/*'])
  ];
  assert.deepEqual(
    normalizeRules(rules).map((item) => item.id),
    ['first', 'last']
  );
});

test('expandPattern：只写 IP 时展开为“任意端口 + 无端口”', () => {
  assert.deepEqual(expandPattern('192.168.3.213'), [
    '*://192.168.3.213:*/*',
    '*://192.168.3.213/*'
  ]);
});

test('expandPattern：只写域名时同样展开两种形式', () => {
  assert.deepEqual(expandPattern('*.github.com'), [
    '*://*.github.com:*/*',
    '*://*.github.com/*'
  ]);
});

test('expandPattern：显式带端口时不再展开端口变体', () => {
  assert.deepEqual(expandPattern('localhost:3000'), ['*://localhost:3000/*']);
  assert.deepEqual(expandPattern('http://192.168.3.213:8080'), [
    'http://192.168.3.213:8080/*'
  ]);
});

test('expandPattern：带协议但没有路径时也展开两种端口形式', () => {
  assert.deepEqual(expandPattern('https://example.com'), [
    'https://example.com:*/*',
    'https://example.com/*'
  ]);
});

test('expandPattern：结尾自动补 `/*` 或 `*`', () => {
  assert.deepEqual(expandPattern('https://example.com/foo'), ['https://example.com/foo/*']);
  assert.deepEqual(expandPattern('https://example.com/foo/'), ['https://example.com/foo/*']);
  assert.deepEqual(expandPattern('https://example.com/'), ['https://example.com/*']);
});

test('expandPattern：完整模式保持不变（幂等）', () => {
  for (const pattern of ['https://example.com/*', '*://*.github.com/*', '*://192.168.3.213:*/*']) {
    assert.deepEqual(expandPattern(pattern), [pattern], `${pattern} 不应被改写`);
  }
  const once = expandPattern('192.168.3.213');
  for (const pattern of once) {
    assert.deepEqual(expandPattern(pattern), [pattern]);
  }
});

test('expandPattern：协议相对写法与空输入', () => {
  assert.deepEqual(expandPattern('//example.com'), [
    '*://example.com:*/*',
    '*://example.com/*'
  ]);
  assert.deepEqual(expandPattern(''), []);
  assert.deepEqual(expandPattern('   '), []);
  assert.deepEqual(expandPattern('http://'), []);
  assert.deepEqual(expandPattern(null), []);
});

test('expandPattern：IPv6 主机带端口时按显式端口处理', () => {
  assert.equal(hostHasPort('[::1]:3000'), true);
  assert.equal(hostHasPort('[::1]'), false);
  assert.equal(hostHasPort('example.com'), false);
  assert.deepEqual(expandPattern('[::1]:3000'), ['*://[::1]:3000/*']);
});

test('expandPatterns：批量展开并去重', () => {
  assert.deepEqual(expandPatterns(['192.168.3.213', '192.168.3.213', '']), [
    '*://192.168.3.213:*/*',
    '*://192.168.3.213/*'
  ]);
  assert.deepEqual(expandPatterns(undefined), []);
});

test('expandPattern：展开结果能被规则引擎匹配（IP 任意端口/无端口）', () => {
  const patterns = expandPattern('192.168.3.213');
  const ipRule = rule('lan', patterns, { name: '内网' });

  assert.equal(match(tab(1, 'http://192.168.3.213/'), [ipRule], {}).ruleId, 'lan');
  assert.equal(match(tab(2, 'http://192.168.3.213:8080/admin'), [ipRule], {}).ruleId, 'lan');
  assert.equal(match(tab(3, 'https://192.168.3.214/'), [ipRule], {}), null);
});

test('标签页群组关闭：仍命中首条规则，不落入后续开启群组的规则', () => {
  const target = tab(1, 'https://example.com/a');
  const first = rule('style-only', ['*://example.com/*'], { tabGroup: { enabled: false, minTabs: 5 } });
  const result = explain(target, [first, fallbackRule], { tabs: [target] });
  assert.equal(result.matched.ruleId, 'style-only');
  assert.equal(result.matched.groupEnabled, false);
  assert.equal(result.matched.thresholdMet, false);
  assert.equal(result.steps.length, 1);
});

test('阈值和批量候选只统计首条命中归属，后续规则不抢占前面规则的页面', () => {
  const first = rule('first', ['https://example.com/special/*']);
  const second = rule('second', ['https://example.com/*'], { tabGroup: { minTabs: 2 } });
  const tabs = [tab(1, 'https://example.com/special/a'), tab(2, 'https://example.com/common')];
  const below = explain(tabs[1], [first, second], { tabs });
  assert.equal(below.matched.ruleId, 'second');
  assert.equal(below.steps.at(-1).count, 1);
  assert.equal(below.matched.thresholdMet, false);
  assert.deepEqual(below.matched.tabIds, [2]);
  tabs.push(tab(3, 'https://example.com/another'));
  const ready = explain(tabs[1], [first, second], { tabs });
  assert.equal(ready.matched.thresholdMet, true);
  assert.deepEqual(ready.matched.tabIds, [2, 3]);
});

test('BUG-11：保留末尾通配符，不给查询参数、片段或路径通配符补 /*', () => {
  for (const input of ['https://example.com/app?tenant=*', 'https://example.com/app?tenant=team-*',
    'https://example.com/app#tenant=*', 'https://example.com/project-*', 'https://example.com/*']) {
    assert.deepEqual(expandPattern(input), [input]);
    assert.deepEqual(expandPatterns(expandPattern(input)), [input]);
  }
  assert.deepEqual(expandPattern('example.com?tenant=*'), ['*://example.com/?tenant=*']);
  const config = rule('tenant', expandPattern('https://example.com/app?tenant=team-*'));
  assert.equal(match(tab(1, 'https://example.com/app?tenant=team-a'), [config]).ruleId, 'tenant');
  assert.equal(match(tab(1, 'https://example.com/app?tenant=other'), [config]), null);
  assert.deepEqual(expandPattern('localhost'), ['*://localhost:*/*', '*://localhost/*']);
  assert.deepEqual(expandPattern('localhost:*'), ['*://localhost:*/*']);
});

test('建组阈值只计同窗口首条规则归属的游离标签，已分组及固定标签不贡献计数', () => {
  const ruleA = rule('specific', ['https://example.com/special/*']);
  const ruleB = rule('broad', ['https://example.com/*'], { tabGroup: { minTabs: 2 } });
  const tabs = [tab(1, 'https://example.com/one'), { ...tab(2, 'https://example.com/two'), groupId: 99 },
    { ...tab(3, 'https://example.com/three'), pinned: true }, tab(4, 'https://example.com/four', 2),
    tab(5, 'https://example.com/special/page')];
  let result = explain(tabs[0], [ruleA, ruleB], { tabs });
  assert.equal(result.steps.at(-1).count, 1);
  assert.equal(result.matched.thresholdMet, false);
  result = explain(tabs[1], [ruleA, ruleB], { tabs: [tabs[1]] });
  assert.equal(result.steps.at(-1).count, 0, '目标已在群组中时不强行补一次计数');
  const ready = [...tabs, tab(6, 'https://example.com/six')];
  assert.equal(explain(ready[0], [ruleA, ruleB], { tabs: ready }).matched.thresholdMet, true);
});
