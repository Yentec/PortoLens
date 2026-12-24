import type { ValidationError } from '@portolens/contracts';

/**
 * Text that PostgreSQL cannot store as it was sent (ADR 0028): a NUL character, refused in `text`
 * and `jsonb` columns, or a lone UTF-16 surrogate, refused in `jsonb` and silently replaced by
 * U+FFFD in `text`. JSON bodies carry both (`"\u0000"`, `"\ud800"`), and the path and the query
 * string carry NUL (`%00`).
 */
export function isUnsafeText(text: string): boolean {
  return text.includes('\u0000') || !text.isWellFormed();
}

/** A value still to visit. It links to its parent: copying paths would cost depth² in memory. */
interface PendingValue {
  readonly value: unknown;
  readonly key?: string | number;
  readonly parent?: PendingValue;
}

/**
 * Every string of a request input that PostgreSQL cannot store, keys included, in the order of the
 * input: `invalid_key` at the path of a key, `invalid_format` at the path of a value.
 *
 * Iterative, never recursive: a 100 kB JSON body can nest arrays 50,000 levels deep, which
 * `JSON.parse` accepts but a recursive walk would answer with a stack overflow (500).
 */
export function findUnsafeText(input: unknown): ValidationError[] {
  const errors: ValidationError[] = [];
  const pending: PendingValue[] = [{ value: input }];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const { value, key } = next;
    if (typeof key === 'string' && isUnsafeText(key)) {
      errors.push({ path: pathOf(next), code: 'invalid_key' });
    }
    if (typeof value === 'string') {
      if (isUnsafeText(value)) {
        errors.push({ path: pathOf(next), code: 'invalid_format' });
      }
      continue;
    }
    if (typeof value !== 'object' || value === null) {
      continue;
    }
    const entries: [string | number, unknown][] = Array.isArray(value)
      ? value.map((element, index): [number, unknown] => [index, element])
      : Object.entries(value);
    // Last in, first out: pushed in reverse, the entries are visited in the order of the input.
    for (let index = entries.length - 1; index >= 0; index -= 1) {
      const [childKey, child] = entries[index] as [string | number, unknown];
      pending.push({ value: child, key: childKey, parent: next });
    }
  }
  return errors;
}

function pathOf(value: PendingValue): (string | number)[] {
  const path: (string | number)[] = [];
  let current: PendingValue | undefined = value;
  while (current?.key !== undefined) {
    path.push(current.key);
    current = current.parent;
  }
  return path.reverse();
}
