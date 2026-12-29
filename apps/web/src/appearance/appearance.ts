/** The looks to choose from, the default ones first (ADR 0044). Their colours are in `styles.css`. */
export const APPEARANCE = {
  theme: ['yentec', 'neutral'],
  /** `system`: the one of the device. */
  mode: ['system', 'light', 'dark'],
} as const;

type Appearance = typeof APPEARANCE;
export type AppearanceName = keyof Appearance;

/** What the page looks like now: `public/appearance.js` has applied the stored choice before the first paint. */
export function chosenAppearance<Name extends AppearanceName>(
  name: Name,
): Appearance[Name][number] {
  const options: readonly Appearance[Name][number][] = APPEARANCE[name];
  const chosen = document.documentElement.dataset[name];
  return options.find((option) => option === chosen) ?? APPEARANCE[name][0];
}

/** Changes the page at once, and the next visits on this device. */
export function chooseAppearance(name: AppearanceName, option: string): void {
  document.documentElement.dataset[name] = option;
  try {
    localStorage.setItem(`portolens.${name}`, option);
  } catch {
    // Ignore: the choice simply will not survive a reload.
  }
}
