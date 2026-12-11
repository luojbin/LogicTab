import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BORDER_SIDES,
  NAMEPLATE_POSITIONS,
  DEFAULT_MARKER,
  normalizeMarker,
  hasVisibleMarker,
  borderStyle,
  nameplateMetrics,
  nameplateStyle
} from '../src/core/marker.js';

test('normalizeMarker：缺省时给出一份「关闭」规格', () => {
  assert.deepEqual(normalizeMarker({}), DEFAULT_MARKER);
  assert.deepEqual(normalizeMarker(null), DEFAULT_MARKER);
  assert.equal(normalizeMarker({}).enabled, false);
});

test('normalizeMarker：enabled 只认 true', () => {
  assert.equal(normalizeMarker({ marker: { enabled: true } }).enabled, true);
  assert.equal(normalizeMarker({ marker: { enabled: 'true' } }).enabled, false);
  assert.equal(normalizeMarker({ marker: { enabled: 1 } }).enabled, false);
});

test('normalizeMarker：过滤未知位置并去重', () => {
  const spec = normalizeMarker({
    marker: {
      enabled: true,
      border: { sides: ['top', 'top', 'diagonal', 'left'], width: 6 },
      nameplate: { positions: ['topLeft', 'nope', 'topLeft', 'bottomRight'], size: 40, fontSize: 18 }
    }
  });

  assert.deepEqual(spec.border.sides, ['top', 'left']);
  assert.deepEqual(spec.nameplate.positions, ['topLeft', 'bottomRight']);
  assert.deepEqual(BORDER_SIDES, ['top', 'right', 'bottom', 'left']);
  assert.equal(NAMEPLATE_POSITIONS.length, 8);
});

test('normalizeMarker：数值越界时收敛到范围内', () => {
  const low = normalizeMarker({
    marker: { border: { width: 0 }, nameplate: { size: 1, fontSize: 2 } }
  });
  assert.equal(low.border.width, 1);
  assert.equal(low.nameplate.size, 8);
  assert.equal(low.nameplate.fontSize, 8);

  const high = normalizeMarker({
    marker: { border: { width: 999 }, nameplate: { size: 999, fontSize: 999 } }
  });
  assert.equal(high.border.width, 24);
  assert.equal(high.nameplate.size, 160);
  assert.equal(high.nameplate.fontSize, 32);
});

test('normalizeMarker：非数字回退到默认值', () => {
  const spec = normalizeMarker({
    marker: { border: { width: 'wide' }, nameplate: { size: null, fontSize: undefined } }
  });
  assert.equal(spec.border.width, 4);
  assert.equal(spec.nameplate.size, 28);
  assert.equal(spec.nameplate.fontSize, 14);
});

test('hasVisibleMarker：需要开启且有边框或 nameplate', () => {
  assert.equal(hasVisibleMarker({ marker: { enabled: true } }), false);
  assert.equal(
    hasVisibleMarker({ marker: { enabled: true, border: { sides: ['top'] } } }),
    true
  );
  assert.equal(
    hasVisibleMarker({ marker: { enabled: true, nameplate: { positions: ['topLeft'] } } }),
    true
  );
  assert.equal(
    hasVisibleMarker({ marker: { enabled: false, border: { sides: ['top'] } } }),
    false
  );
});

test('normalizeMarker：边框默认不透明，nameplate 默认 60', () => {
  const spec = normalizeMarker({});
  assert.equal(spec.border.opacity, 100);
  assert.equal(spec.nameplate.opacity, 60);
});

test('normalizeMarker：边框与 nameplate 的不透明度分别收敛到 0–100', () => {
  const high = normalizeMarker({
    marker: { border: { opacity: 150 }, nameplate: { opacity: 999 } }
  });
  assert.equal(high.border.opacity, 100);
  assert.equal(high.nameplate.opacity, 100);

  const low = normalizeMarker({
    marker: { border: { opacity: -10 }, nameplate: { opacity: -1 } }
  });
  assert.equal(low.border.opacity, 0);
  assert.equal(low.nameplate.opacity, 0);

  const strings = normalizeMarker({
    marker: { border: { opacity: '70' }, nameplate: { opacity: '30' } }
  });
  assert.equal(strings.border.opacity, 70);
  assert.equal(strings.nameplate.opacity, 30);

  const missing = normalizeMarker({
    marker: { border: { opacity: null }, nameplate: { opacity: null } }
  });
  assert.equal(missing.border.opacity, 100);
  assert.equal(missing.nameplate.opacity, 60);
});

test('normalizeMarker：显式部分不透明度按各自的值收敛', () => {
  const spec = normalizeMarker({ marker: { border: { opacity: 90 } } });
  assert.equal(spec.border.opacity, 90);
  assert.equal(spec.nameplate.opacity, 60);
});

test('borderStyle：四条边各自贴边', () => {
  assert.deepEqual(borderStyle('top', 6), { left: '0', right: '0', height: '6px', top: '0' });
  assert.deepEqual(borderStyle('bottom', 6), { left: '0', right: '0', height: '6px', bottom: '0' });
  assert.deepEqual(borderStyle('left', 5), { top: '0', bottom: '0', width: '5px', left: '0' });
  assert.deepEqual(borderStyle('right', 5), { top: '0', bottom: '0', width: '5px', right: '0' });
});

test('nameplateStyle：上下贴边、宽度随文字、内侧圆角', () => {
  const top = nameplateStyle('top', '开发环境', 30, 14);
  assert.equal(top.width, 'auto');
  assert.equal(top.height, '30px');
  assert.equal(top.left, '50%');
  assert.equal(top.transform, 'translateX(-50%)');
  assert.equal(top.borderRadius, '0 0 11px 11px');

  const bottom = nameplateStyle('bottom', '开发环境', 30, 14);
  assert.equal(bottom.borderRadius, '11px 11px 0 0');
});

test('nameplateStyle：左右为竖排贴边标签，圆角在内侧', () => {
  const left = nameplateStyle('left', '开发环境', 30, 14);
  assert.equal(left.width, '30px');
  assert.equal(left.writingMode, 'vertical-rl');
  assert.equal(left.borderRadius, '0 11px 11px 0');

  const right = nameplateStyle('right', '开发环境', 30, 14);
  assert.equal(right.borderRadius, '11px 0 0 11px');
});

test('nameplateStyle：四角为斜带，长度按文字放大且端头越过边缘', () => {
  const corner = nameplateStyle('topRight', '开发环境', 30, 14);
  assert.equal(corner.width, '168px');
  assert.equal(corner.height, '30px');
  assert.equal(corner.transform, 'rotate(45deg)');
  assert.ok(parseFloat(corner.right) < 0, '横向偏移为负，端头才会伸到边缘外');
  assert.ok(parseFloat(corner.top) > 0);

  const expectedTop = 120 * 0.3536 - 15;
  assert.ok(Math.abs(parseFloat(corner.top) - expectedTop) < 0.01);
});

test('nameplateMetrics：长文字放大长度，但有上限', () => {
  const short = nameplateMetrics('开发', 30, 14);
  assert.equal(short.baseLength, 120);
  assert.equal(short.length, 168);

  const medium = nameplateMetrics('一个特别长的分组名称', 30, 14);
  assert.ok(medium.baseLength > 120);
  assert.equal(medium.length, Math.round(medium.baseLength * 1.4));

  const veryLong = nameplateMetrics('开发'.repeat(30), 30, 14);
  assert.equal(veryLong.baseLength, 420);
  assert.equal(veryLong.length, 588);
});

test('nameplateStyle：可传更小的长度下限，让斜带贴近角部（预览用）', () => {
  const normal = nameplateStyle('topLeft', 'XXX', 12, 5);
  const compact = nameplateStyle('topLeft', 'XXX', 12, 5, { minLength: 60, maxLength: 120 });

  assert.ok(parseFloat(compact.width) < parseFloat(normal.width));
  assert.ok(parseFloat(compact.left) > parseFloat(normal.left), '负偏移更小，说明更靠近角部');
  assert.ok(Math.abs(parseFloat(compact.top) - (60 * 0.3536 - 6)) < 0.01);
});

test('normalizeMarker：无配置时默认四边边框 + 左上角 nameplate', () => {
  const spec = normalizeMarker({});
  assert.deepEqual(spec.border.sides, ['top', 'right', 'bottom', 'left']);
  assert.deepEqual(spec.nameplate.positions, ['topLeft']);
  assert.equal(spec.enabled, false);
});

test('normalizeMarker：显式写了 marker 就按内容来（不套默认边框）', () => {
  const spec = normalizeMarker({ marker: { enabled: true } });
  assert.deepEqual(spec.border.sides, []);
  assert.deepEqual(spec.nameplate.positions, []);
  assert.equal(spec.enabled, true);
});
