# 0022. Request validation

- Status: Accepted, path parameters amended by [0028](0028-unsafe-text-and-path-parameters.md)
- Date: 2026-12-17

## Context

0012 asks for a custom `ZodValidationPipe` with the API of `nestjs-zod`, and 0018 for the API to
validate every request (body, parameters, query) before a controller uses it. Neither says what an
invalid request answers, what happens to a property the schema does not declare, nor how a route
that forgot its schema is caught.

Checked with Zod 4.6, NestJS 12 and Express 5:

- `nestjs-zod` 5.6 still requires NestJS 10 or 11.
- A Zod issue has a `code`, a `path` (array indexes as numbers) and an English `message`. Zod no
  longer copies the value received into it, except the names of unknown keys
  (`unrecognized_keys`).
- `z.strictObject` is strict on its own level only: a nested `z.object` silently drops unknown keys.
- Express 5 parses the query string with its `simple` parser: every value is a string, a repeated
  name gives an array, and brackets build no nested object.
- dependency-cruiser forbade a module to use the HTTP layer of another, so the controllers of a
  business module could not use `createZodDto` from `platform`.

## Decision

### Pipe

- `ZodValidationPipe` is global (`configureApp`). A controller parameter declares its type with
  `createZodDto(schema)`; the pipe parses the input with that schema and hands over the result:
  converted (`z.coerce` for the query) and without what the schema does not declare.
- **An input without a Zod DTO is a bug.** A `@Body()`, `@Query()` or `@Param()` parameter whose
  type is not a Zod DTO throws `UnvalidatedInputError` (500, logged), whatever the request. Each
  route takes its body, query and path parameters whole, each with its DTO; `@Param('id')` and
  `@Body('field')` are refused too. Custom decorators are left alone: their values come from the
  server. `nestjs-zod` lets such parameters through unchecked instead.
- Request schemas use `z.strictObject` at every level: an unknown property is an error, not a
  silently dropped value (a misspelt `catgoryId`). Responses keep tolerant schemas on the web side
  (0018).

### Response

- An invalid input answers **400 `VALIDATION_FAILED`**, which adds a row to the mapping of 0019.
  `params` is empty; the extension member `errors` lists what is wrong:

  ```json
  {
    "code": "VALIDATION_FAILED",
    "params": {},
    "errors": [{ "path": ["lines", 0, "amount"], "code": "invalid_format" }]
  }
  ```

- `path` goes from the root of the input; `code` is the Zod issue code, a closed list in the
  contract (`VALIDATION_ISSUE_CODES`) that a type test keeps equal to the codes of Zod.
- Never a Zod message, a pattern or a value received. Unknown keys give one error each, at their own
  path: their names, sent by the client, go back to that client only and are never logged.
- At most 50 errors: a 100 kB body can hold thousands of invalid values.
- No constraint values (`maximum`, `format`) and no input location (body, query or path) for now:
  forms validate on the client with the same schemas, and NestJS stops at the first invalid
  parameter. Both can be added later without breaking the web app (0018).
- A validation failure is the client's fault: it is not logged, the access line shows the 400.

### Module boundaries

- The HTTP layer of a module may use the HTTP layer of `platform` (`createZodDto` now; guards and
  decorators later), and nothing else of another module's HTTP layer. Other layers still never use
  an HTTP layer (dependency-cruiser rules `no-cross-module-http` and `http-only-to-platform-http`).

## Alternatives considered

- **`nestjs-zod`**: does not support NestJS 12 (0003, 0012).
- **Letting inputs without a DTO through**, as `nestjs-zod` does: a forgotten type would leave a
  route unvalidated without any sign.
- **Dropping unknown properties** (`z.object`): a misspelt field would be lost without an error.
- **JSON Pointers** (`"#/lines/0/amount"`, as in the examples of RFC 9457): a path array maps
  directly to form field names, without parsing.
- **Keeping the Zod messages**: English display text (0014), sometimes with the key received.
- **Putting `createZodDto` in `platform/application`** or in a shared folder out of the modules: an
  HTTP building block in the application layer, or a folder that no module owns (0011).

## Consequences

- No controller sees an input that its schema rejects; a route that forgot its schema fails at its
  first test.
- Every route needs a DTO for each input it reads, even a single path parameter.
- A guard runs before the pipes: it reads path parameters unvalidated (lot 4).
- `createZodDto` keeps the API of `nestjs-zod`: moving to it changes imports, plus the refusal of
  inputs without a DTO, which it does not have.
