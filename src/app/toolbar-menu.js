const OPTIONS_MENU_ID = 'logictab-options';

/** Firefox 图标右键菜单；菜单持久化，后台唤醒时只重挂事件监听。 */
export function registerToolbarMenu(api, onError = () => {}) {
  if (!api.menus) return;
  api.runtime.onInstalled.addListener(async () => {
    try {
      // 清理更名前的持久化菜单，再替换当前项，避免升级后重复。
      await api.menus.remove('tabpilot-options').catch(() => {});
      await api.menus.remove(OPTIONS_MENU_ID).catch(() => {});
      api.menus.create({
        id: OPTIONS_MENU_ID,
        title: api.i18n.getMessage('optionsMenu'),
        contexts: ['action']
      }, () => {
        if (api.runtime.lastError) onError(api.runtime.lastError.message);
      });
    } catch (err) {
      onError(String(err));
    }
  });
  api.menus.onClicked.addListener((info) => {
    if (info.menuItemId === OPTIONS_MENU_ID) {
      return api.runtime.openOptionsPage().catch(err => onError(String(err)));
    }
  });
}
