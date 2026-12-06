/** 工具栏结果只描述已完成的动作，不使用批量归组中的估算数量。 */
export function toolbarFeedback(result, language, failed = false) {
  const en = language === 'en';
  if (failed) return en ? 'LogicTab: Action failed. Try again.' : 'LogicTab：操作失败，请重试。';
  const parts = [result.action === 'organizeByRules'
    ? (en ? 'LogicTab: Regrouping complete' : 'LogicTab：重新分组完成')
    : (en ? 'LogicTab: Sync complete' : 'LogicTab：同步完成')];
  const actions = {
    syncCollapseInactive: en ? 'collapsed inactive groups' : '折叠非活动标签页群组',
    syncCollapseAll: en ? 'collapsed all groups' : '折叠所有标签页群组'
  };
  if (actions[result.action]) parts.push(`${actions[result.action]} ${result.collapsed}`);
  if (result.failed) parts.push(en ? `${result.failed} failed` : `${result.failed} 项失败`);
  return parts.join(' · ');
}
