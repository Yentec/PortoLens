/** A request schema of `@portolens/contracts`: all that is needed here is what it refuses. */
export interface RequestSchema<Body> {
  safeParse(
    value: unknown,
  ):
    | { readonly success: true; readonly data: Body }
    | { readonly success: false; readonly error: { readonly issues: readonly Issue[] } };
}

/** What the contract or the API says about one invalid value (ADR 0022). */
interface Issue {
  readonly path: readonly PropertyKey[];
}

type FormValues<Body> =
  | { readonly isValid: true; readonly body: Body }
  | { readonly isValid: false; readonly invalidFields: ReadonlySet<string> };

/** Checks what the user typed, with `added` for what they do not choose there. */
export function readForm<Body>(
  schema: RequestSchema<Body>,
  form: HTMLFormElement,
  added: object = {},
): FormValues<Body> {
  const parsed = schema.safeParse({ ...requestOf(form), ...added });
  return parsed.success
    ? { isValid: true, body: parsed.data }
    : { isValid: false, invalidFields: fieldsOf(parsed.error.issues) };
}

/**
 * `opening.date` fills the property `date` of the property `opening`, and `lines.0.amount` the one of the first item
 * of `lines`. A checkbox is `true` or `false`: a `FormData` leaves out the one that is not checked.
 */
function requestOf(form: HTMLFormElement): object {
  const fields = new Map<string, unknown>(new FormData(form));
  for (const box of form.querySelectorAll<HTMLInputElement>('input[type=checkbox][name]')) {
    fields.set(box.name, box.checked);
  }
  const request: Container = {};
  for (const [name, value] of fields) {
    const path = name.split('.');
    const last = path.pop() ?? '';
    let container = request;
    path.forEach((property, depth) => {
      const isList = /^\d+$/.test(path[depth + 1] ?? last);
      container = (container[property] ??= isList ? [] : {}) as Container;
    });
    container[last] = value;
  }
  return request;
}

type Container = Record<string, unknown>;

/** The names of the fields to correct: a field has the name of the property it fills. */
export function fieldsOf(issues: readonly Issue[]): ReadonlySet<string> {
  return new Set(issues.map(({ path }) => path.join('.')));
}
