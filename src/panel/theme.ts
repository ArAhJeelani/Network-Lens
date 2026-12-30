/** Follows the DevTools theme, which can differ from the OS theme. */
export function syncTheme(): void {
  const apply = (name: string) => {
    document.documentElement.dataset['theme'] = name === 'dark' ? 'dark' : 'light';
  };
  const { panels } = chrome.devtools;
  apply(panels.themeName);
  panels.setThemeChangeHandler(apply);
}
