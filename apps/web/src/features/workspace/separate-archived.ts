interface Archivable {
  readonly archivedAt: string | null;
}

/** The API gives one list, archived items included (ADR 0040). Each part keeps its order. */
export function separateArchived<T extends Archivable>(items: readonly T[]) {
  return {
    current: items.filter(({ archivedAt }) => archivedAt === null),
    archived: items.filter(({ archivedAt }) => archivedAt !== null),
  };
}
