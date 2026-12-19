# 0025. Security headers of the API

- Status: Accepted
- Date: 2026-12-19

## Context

0013 requires `helmet`, HSTS and a strict CSP, and 0003 accepts the dependency. Still open: which
values suit an API that only answers JSON, and what `helmet` leaves out.

Checked on the running API and on `helmet` 9.0.0:

- the API named its framework (`X-Powered-By`), sent an `ETag` computed by Express from the body,
  and no `Cache-Control`: nothing prevented a browser from keeping financial data on its disk;
- the default CSP of `helmet` is written for HTML pages, and it does not set `Cache-Control`.

## Decision

- `setSecurityHeaders` (`platform/http`) is registered by `configureApp` before the body parser:
  every response has the headers, errors included.
- **CSP**: `default-src 'none'; frame-ancestors 'none'`, with `X-Frame-Options: DENY` for older
  browsers. A response opened as a page loads nothing and cannot be framed.
- **`Cache-Control: no-store`** on every response.
- **The automatic `ETag` of Express is off.** With `no-store` there is nothing to revalidate, and a
  hash of the body must not be mistaken for the version of an entity, which `If-Match` compares.
- **HSTS** keeps the default of `helmet`: one year, subdomains included, without `preload`.
- The other headers keep the defaults of `helmet`.

## Alternatives considered

- **The default CSP of `helmet`**: allows scripts, styles and frames that the API never serves.
- **`Cache-Control: private, no-cache`**: allows 304 answers, but the browser stores the data.
- **HSTS only once online**: browsers ignore it over plain HTTP, so it changes nothing locally, and
  a setting to switch on later can be forgotten.

## Consequences

- The web application needs its own policy, where its pages are served: lot 11.
- HSTS binds every subdomain of the API host for a year in the browsers that saw it. Review it when
  the domain is chosen, before going online (lot 12).
- The web application caches responses in memory only (TanStack Query).
