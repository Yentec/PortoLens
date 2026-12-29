import axe from 'axe-core';

/**
 * What axe finds wrong in the document: the rule, and the elements that break it (ADR 0042). It sees
 * what the elements are, not what they look like: jsdom draws nothing.
 */
export async function accessibilityProblems(): Promise<string[]> {
  const { violations } = await axe.run(document, {
    elementRef: true,
    // Both have to draw: a real browser checks them.
    rules: {
      'color-contrast': { enabled: false },
      'label-content-name-mismatch': { enabled: false },
    },
  });
  return violations.flatMap(({ id, nodes }) => {
    const wrong = nodes.filter(({ element }) => id !== 'region' || !isInPopup(element));
    return wrong.length === 0
      ? []
      : `${id}: ${wrong.map(({ html }) => html.slice(0, 120)).join(', ')}`;
  });
}

/** Base UI puts an open list or menu at the end of the document, outside of the parts of the page: `region` refuses it. */
function isInPopup(element: HTMLElement | undefined): boolean {
  return element?.closest('[role="listbox"], [role="menu"]') instanceof HTMLElement;
}
