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
  const parsed = schema.safeParse({ ...requestOf(new FormData(form)), ...added });
  return parsed.success
    ? { isValid: true, body: parsed.data }
    : { isValid: false, invalidFields: fieldsOf(parsed.error.issues) };
}

/** `opening.date` fills the property `date` of the property `opening`: one level is all that requests have. */
function requestOf(fields: FormData): object {
  const request: Record<string, unknown> = {};
  for (const [name, value] of fields) {
    const [property = '', inside] = name.split('.');
    request[property] =
      inside === undefined ? value : { ...(request[property] as object), [inside]: value };
  }
  return request;
}

/** The names of the fields to correct: a field has the name of the property it fills. */
export function fieldsOf(issues: readonly Issue[]): ReadonlySet<string> {
  return new Set(issues.map(({ path }) => path.join('.')));
}
