type PostgresError = {
  code?: unknown;
  constraint?: unknown;
  constraint_name?: unknown;
};

export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const cause = error instanceof Error && error.cause ? error.cause : error;
  if (typeof cause !== "object" || cause === null) return false;
  const pg = cause as PostgresError;
  return (
    pg.code === "23505" &&
    (pg.constraint_name ?? pg.constraint) === constraint
  );
}
