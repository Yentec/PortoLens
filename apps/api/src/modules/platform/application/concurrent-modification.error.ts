/**
 * The entity has changed since the client read it: the API answers 412 CONCURRENT_MODIFICATION
 * (`platform/http/problem.ts`, ADR 0038), and the change is not made. Not a DomainError: no business
 * rule is involved.
 */
export class ConcurrentModificationError extends Error {
  override readonly name = 'ConcurrentModificationError';

  constructor() {
    super('The entity was changed by another request.');
  }
}

/**
 * Checks that an entity is still at the version that the client read (`@IfMatch()`). A use case calls
 * it once it has loaded the entity **with `FOR UPDATE`**: without the lock, two requests could read
 * the same version and both pass.
 *
 * What the client asks for may be in place already, because the answer of a first attempt was lost:
 * the use case then returns the entity as it is, without calling this function (ADR 0038).
 *
 * @throws ConcurrentModificationError when the versions differ.
 */
export function expectVersion(entity: { readonly version: number }, expected: number): void {
  if (entity.version !== expected) {
    throw new ConcurrentModificationError();
  }
}
