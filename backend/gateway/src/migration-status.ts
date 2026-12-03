export function compareMigrations(expected: readonly string[], applied: readonly string[]) {
  const expectedSet = new Set(expected);
  const appliedSet = new Set(applied);
  const pending = expected.filter((name) => !appliedSet.has(name));
  const unknown = applied.filter((name) => !expectedSet.has(name));

  return {
    pending,
    unknown,
    current: pending.length === 0 && unknown.length === 0,
  };
}
