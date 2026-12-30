# Architecture Decision Records

Each significant decision is recorded here with its context and consequences.
Accepted ADRs are never rewritten: a changed decision gets a new ADR that supersedes the old one.

| ADR                                                    | Title                                      | Status                                         |
| ------------------------------------------------------ | ------------------------------------------ | ---------------------------------------------- |
| [0000](0000-record-architecture-decisions.md)          | Record architecture decisions              | Accepted                                       |
| [0001](0001-architecture-style-scope-and-stack.md)     | Architecture style, prototype scope, stack | Accepted                                       |
| [0002](0002-repository-and-toolchain.md)               | Repository layout and toolchain            | Accepted                                       |
| [0003](0003-dependency-policy.md)                      | Dependency policy                          | Accepted                                       |
| [0004](0004-ledger-model.md)                           | Ledger model                               | Accepted, amended by 0037 and 0045             |
| [0005](0005-money-currencies-dates-and-ids.md)         | Money, currencies, dates and identifiers   | Accepted, amounts of a request added by 0039   |
| [0006](0006-categories-refunds-and-fixed-charges.md)   | Categories, refunds and fixed charges      | Accepted, API and names added by 0040          |
| [0007](0007-transfers-and-investment-accounts.md)      | Transfers and investment accounts          | Accepted                                       |
| [0008](0008-dashboard-metrics.md)                      | Dashboard metrics                          | Accepted                                       |
| [0009](0009-tenancy-and-data-isolation.md)             | Tenancy and data isolation                 | Accepted, tenant of a creation amended by 0035 |
| [0010](0010-database-integrity-and-migrations.md)      | Database integrity and migrations          | Accepted                                       |
| [0011](0011-backend-architecture.md)                   | Backend architecture                       | Accepted, amended by 0035 and 0038             |
| [0012](0012-http-api-contracts.md)                     | HTTP API contracts                         | Accepted, amended by 0038 and 0046             |
| [0013](0013-authentication-and-security.md)            | Authentication and security                | Accepted, integration amended by 0029          |
| [0014](0014-internationalisation.md)                   | Internationalisation                       | Accepted, email text amended by 0031           |
| [0015](0015-testing-strategy.md)                       | Testing strategy                           | Accepted                                       |
| [0016](0016-deferred-capabilities.md)                  | Deferred capabilities                      | Accepted                                       |
| [0017](0017-erasable-syntax-scope.md)                  | Scope of `erasableSyntaxOnly`              | Accepted                                       |
| [0018](0018-mutual-validation-at-the-http-boundary.md) | Mutual validation at the HTTP boundary     | Accepted                                       |
| [0019](0019-problem-details-format.md)                 | Problem Details format                     | Accepted, amended by 0035                      |
| [0020](0020-request-identifier-and-logs.md)            | Request identifier and logs                | Accepted                                       |
| [0021](0021-unit-of-work.md)                           | Unit of work                               | Accepted, amended by 0032, 0034 and 0035       |
| [0022](0022-request-validation.md)                     | Request validation                         | Accepted, path parameters amended by 0028      |
| [0023](0023-idempotency-keys.md)                       | Idempotency keys                           | Accepted, amended by 0035 and 0038             |
| [0024](0024-audit-log.md)                              | Audit log                                  | Accepted                                       |
| [0025](0025-security-headers.md)                       | Security headers of the API                | Accepted                                       |
| [0026](0026-rate-limiting.md)                          | Rate limiting                              | Accepted, amended by 0033                      |
| [0027](0027-web-api-client.md)                         | API client of the web application          | Accepted, amended by 0036 and 0043             |
| [0028](0028-unsafe-text-and-path-parameters.md)        | Unsafe text and path parameters            | Accepted, identifiers in lower case by 0045    |
| [0029](0029-better-auth-integration.md)                | Better Auth integration                    | Accepted, email index amended by 0030          |
| [0030](0030-authentication-tables.md)                  | Authentication tables                      | Accepted                                       |
| [0031](0031-emails.md)                                 | Emails                                     | Accepted                                       |
| [0032](0032-authentication-module.md)                  | Authentication module                      | Accepted                                       |
| [0033](0033-authentication-routes.md)                  | Authentication routes                      | Accepted                                       |
| [0034](0034-request-guards.md)                         | Request guards                             | Accepted                                       |
| [0035](0035-workspace-creation.md)                     | Workspace creation                         | Accepted                                       |
| [0036](0036-web-routing-and-session.md)                | Web application: routing, session, forms   | Accepted, amended by 0042 and 0043             |
| [0037](0037-invariant-identifiers.md)                  | Invariant identifiers                      | Accepted                                       |
| [0038](0038-entity-versions.md)                        | Entity versions                            | Accepted                                       |
| [0039](0039-amounts-and-dates-in-contracts.md)         | Amounts and dates in the contracts         | Accepted, earliest date added by 0041          |
| [0040](0040-categories.md)                             | Categories                                 | Accepted, reason of a lock corrected by 0045   |
| [0041](0041-accounts.md)                               | Accounts                                   | Accepted                                       |
| [0042](0042-design-system.md)                          | Design system                              | Accepted, amended by 0044                      |
| [0043](0043-ledger-screens.md)                         | Screens of the ledger                      | Accepted                                       |
| [0044](0044-shadcn-components-and-themes.md)           | Components of shadcn/ui, and themes        | Accepted, amended by 0047 and 0048             |
| [0045](0045-transactions.md)                           | Transactions                               | Accepted                                       |
| [0046](0046-operation-list.md)                         | Operation list                             | Accepted                                       |
| [0047](0047-typed-fields.md)                           | Fields that are typed                      | Accepted                                       |
| [0048](0048-operation-screens.md)                      | Screens of the operations                  | Accepted                                       |

New ADRs start from [template.md](template.md).
