export const TABS = [
  { id: 'waterfall', label: 'Waterfall' },
  { id: 'issues', label: 'Issues' },
  { id: 'compare', label: 'Compare' },
] as const;

export type TabId = (typeof TABS)[number]['id'];

/** Tab to move to for a key press, or null if the key is not a tab key. */
export function tabForKey(current: TabId, key: string): TabId | null {
  const index = TABS.findIndex((tab) => tab.id === current);
  const last = TABS.length - 1;
  let next: number;
  switch (key) {
    case 'ArrowRight': next = index === last ? 0 : index + 1; break;
    case 'ArrowLeft': next = index === 0 ? last : index - 1; break;
    case 'Home': next = 0; break;
    case 'End': next = last; break;
    default: return null;
  }
  return TABS[next]?.id ?? null;
}
