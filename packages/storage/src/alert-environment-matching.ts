/** The expressions are internal SQL fragments. An absent environment only matches unfiltered rules. */
export function alertMatchesEnvironmentSql(rule: string, environment: string): string {
  return `(cardinality(${rule}.environments) = 0 OR
    NULLIF(${environment}, 'unknown') = ANY(${rule}.environments))`;
}
