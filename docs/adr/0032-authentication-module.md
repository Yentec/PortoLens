# 0032. Authentication module

- Status: Accepted
- Date: 2026-12-28

## Context

0013 asks for passwords checked against known breaches and 0029 chooses argon2id. Neither says what
happens when the breach service does not answer, nor how two ways of typing one password are treated.
Checked with Better Auth 1.7.32, Node.js 26 and the range API of Pwned Passwords:

- The default hash of Better Auth normalises the password (Unicode NFKC) first. A hash function
  that we supply receives the password as it was typed: "é" may be one character or two, depending on
  the system, and the password would be refused on another device.
- Pwned Passwords receives the first 5 digits of a SHA-1 and answers with about 2,000 hashes (80 kB)
  in 30 to 170 ms, without a key.

## Decision

### Password hash

- As decided in 0029. **The password is normalised (NFKC)** before it is hashed, verified or looked up
  in breaches, by one function (`normalizePassword`).
- Verification reads the parameters in the stored hash: stronger ones can be used later while the
  existing passwords keep working.
- A stored hash that is not an argon2id PHC string is a bug: it throws, it is not a wrong password.

### Breached passwords

- `BreachedPasswords` (`identity/application`), implemented by `PwnedPasswords`. The routes that set a
  password (sign-up, new password) call it before Better Auth.
- A password seen **once** is refused.
- **When the service does not answer within 2 s, or answers something else, the password is
  accepted** and a warning is logged: an outage of a third party must not prevent signing up.
- The password never leaves the API, nor its whole hash. `Add-Padding` hides the size of the answer
  from whoever watches the network. The logs hold the reason of a failure, never the prefix.
- Tests never call the service: they use `FakeBreachedPasswords`, and `PwnedPasswords` is tested
  against a local HTTP server.

## Alternatives considered

- **The `haveibeenpwned` plugin of Better Auth**: its error, its time limit and its logs are not ours,
  and it only runs inside the routes of Better Auth.
- **Refusing the password when the service is down**: safer for one password, but nobody could sign up
  or choose a new password during the outage.
- **A copy of the list on our server**: no third party, but tens of gigabytes to store and update.
- **Refusing without normalising** any password outside ASCII: NIST SP 800-63B asks to accept them.

## Consequences

- A breached password may be accepted during an outage: the warnings of the logs tell how often.
- Sign-up depends on an outgoing HTTPS request, up to 2 s longer when the service is slow. It must run
  outside any transaction (0021).
