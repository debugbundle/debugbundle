// Only these database-only rehearsals run in the unit qualification container.
// General integration tests also require Redis/S3 and retain their separate lane.
export const PROJECT_SERVICE_TEST_FILES = [
  "tests/integration/analytics-public-flows.integration.test.ts",
  "tests/integration/alert-admission-and-coverage.integration.test.ts",
  "tests/integration/availability-checks.integration.test.ts",
  "tests/integration/availability-maintenance.integration.test.ts",
  "tests/integration/incident-trends.integration.test.ts",
  "tests/integration/object-namespace-deletion-state.integration.test.ts",
  "tests/integration/project-invite-resend.integration.test.ts",
  "tests/integration/raw-ingestion-admission.integration.test.ts",
  "tests/integration/request-route-evidence.integration.test.ts",
  "tests/integration/storage-usage-migrations.integration.test.ts",
  "tests/integration/alert-scope-projection.integration.test.ts",
  "tests/integration/project-merge-interfaces.integration.test.ts",
  "tests/integration/project-services.integration.test.ts",
  "tests/integration/project-origin-scopes.integration.test.ts",
  "tests/integration/project-merge-operations.integration.test.ts",
  "tests/integration/project-consolidated-reads.integration.test.ts",
  "tests/integration/project-probe-scopes.integration.test.ts",
  "tests/integration/project-capture-rule-scopes.integration.test.ts",
  "tests/integration/project-automation-scopes.integration.test.ts",
  "tests/integration/project-notification-scopes.integration.test.ts",
  "tests/integration/project-weekly-report-scopes.integration.test.ts",
  "tests/integration/project-health-scopes.integration.test.ts",
  "tests/integration/project-lifecycle-scopes.integration.test.ts",
  "tests/integration/project-analytics-scopes.integration.test.ts"
];
