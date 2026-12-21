export type TabName = 'index' | 'tools' | 'files' | 'settings';

/** The parts of the `useNavigation()` object used here. */
type NavigationLike = {
  getState(): unknown;
  dispatch(action: { type: string; payload?: object; target?: string }): void;
};

type RootStateLike = {
  key: string;
  routes: { name: string; state?: { key?: string } }[];
};

/** From inside a tab screen, switch to another tab. `navigation` is the tab screen's own navigation. */
export function jumpToTab(
  navigation: NavigationLike,
  tab: TabName,
  params?: Record<string, string>,
): void {
  const tabs = navigation.getState() as unknown as { key: string } | undefined;
  navigation.dispatch({ type: 'JUMP_TO', payload: { name: tab, params }, ...(tabs ? { target: tabs.key } : null) });
}

/**
 * From a screen pushed on the root stack (e.g. a tool), switch the bottom tabs to `tab`
 * and close everything above them.
 *
 * Uses name-based navigator actions addressed by navigator key instead of URLs:
 * URL navigation (`dismissTo('/(tabs)/index')`) resolved to an unmatched route here.
 */
export function exitToTab(
  navigation: NavigationLike,
  tab: TabName,
  params?: Record<string, string>,
): void {
  const root = navigation.getState() as unknown as RootStateLike | undefined;
  if (!root) return;
  const tabsKey = root.routes.find((r) => r.name === '(tabs)')?.state?.key;
  // 1. Switch the (still mounted) tab navigator underneath.
  if (tabsKey) {
    navigation.dispatch({ type: 'JUMP_TO', payload: { name: tab, params }, target: tabsKey });
  }
  // 2. Pop the root stack back to the tabs.
  navigation.dispatch({ type: 'POP_TO_TOP', target: root.key });
}
