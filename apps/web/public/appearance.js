/* global document, localStorage */

// Runs before the first image of the page, which would otherwise be in the wrong colours for a moment. A file
// of its own, not a script inside of index.html: the CSP will refuse those (ADR 0044). What is stored is not
// checked here: a value that styles.css does not know changes nothing.
for (const name of ['theme', 'mode']) {
  try {
    const chosen = localStorage.getItem(`portolens.${name}`);
    if (chosen !== null) {
      document.documentElement.dataset[name] = chosen;
    }
  } catch {
    // The storage may be blocked: the default look applies.
  }
}
