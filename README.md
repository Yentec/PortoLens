# PortoLens

Personal finance and wealth management SaaS, built as a modular monolith.

## Requirements

- Node.js 26 (see `.nvmrc`)
- npm 11

## Repository layout

```
apps/         deployable applications (API, web)
packages/     shared libraries (primitives, contracts)
docs/adr/     architecture decision records
```

## Getting started

```bash
nvm use
npm install
cp .env.example .env   # local settings; change the passwords if you like
```

Docker runs the local PostgreSQL and Mailpit, which catches the emails. Then, once:

```bash
npm run db:up          # start PostgreSQL and Mailpit (compose.yaml)
npm run db:roles       # create the roles of the application (ADR 0009)
npm run db:shadow      # create the database that checks the migrations
npm run db:migrate     # apply the migrations
npm run build          # the API loads the built packages/, not their sources
```

Every day:

```bash
npm run db:up          # if PostgreSQL and Mailpit are stopped
npm run dev:api        # API on http://localhost:3000/api
npm run dev:web        # web app on http://localhost:5173
npm run verify         # every check, as the CI runs them
```

The API sends no real email, whatever the address: read them on http://localhost:8025 (Mailpit).
After a change in `packages/`, run `npm run build` with the API stopped, then start it again.
Until the API has compiled, Vite logs `ECONNREFUSED`: try again a moment later.

The first time, open http://localhost:5173 and:

1. create an account, with any address and a password of 12 characters or more that no known breach
   holds;
2. open the link of the email, in Mailpit, and type the password again;
3. name your workspace and choose its time zone;
4. add an account, with its balance on the day when you start to follow it, and change the two categories that
   you find there;
5. add your operations, from the account or from the page of the operations.

`CLAUDE.md` lists every command; `docs/roadmap.md` gives the status of the project.
