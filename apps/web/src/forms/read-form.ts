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
  const parsed = schema.safeParse({ ...Object.fromEntries(new FormData(form)), ...added });
  return parsed.success
    ? { isValid: true, body: parsed.data }
    : { isValid: false, invalidFields: fieldsOf(parsed.error.issues) };
}

/** The names of the fields to correct: a field has the name of the property it fills. */
export function fieldsOf(issues: readonly Issue[]): ReadonlySet<string> {
  return new Set(issues.map(({ path }) => String(path[0] ?? '')));
}
