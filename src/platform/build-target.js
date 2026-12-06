/** 构建时注入目标及默认主题；直接运行源码时使用 Firefox 默认值。 */
export const BUILD_TARGET = typeof __LOGICTAB_TARGET__ === 'string' ? __LOGICTAB_TARGET__ : 'firefox';
export const BUILD_DEFAULT_COLOR_THEME = typeof __LOGICTAB_DEFAULT_THEME__ === 'string'
  ? __LOGICTAB_DEFAULT_THEME__ : 'firefox-light';
export const BUILD_COLOR_LABEL_SET = typeof __LOGICTAB_COLOR_LABEL_SET__ === 'string'
  ? __LOGICTAB_COLOR_LABEL_SET__ : 'standard';
