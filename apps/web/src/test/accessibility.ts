import axe from 'axe-core';

/**
 * What axe finds wrong in the document: the rule, and the elements that break it (ADR 0042). It sees
 * what the elements are, not what they look like: jsdom draws nothing.
 */
export async function accessibilityProblems(): Promise<string[]> {
  const { violations } = await axe.run(document, {
    rules: { 'color-contrast': { enabled: false } },
  });
  return violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html.slice(0, 120)).join(', ')}`,
  );
}
