import { vi } from "vitest";

import { createApiServer } from "../../apps/api/src/server.ts";
import { mockedObject, type MockedMethods } from "./vitest.ts";

export type ApiServerDependencies = Parameters<typeof createApiServer>[0];
type AuthRateLimiterDependency = MockedMethods<
  NonNullable<ApiServerDependencies["authRateLimiter"]>
>;
type AuditLoggingDependency = MockedMethods<NonNullable<ApiServerDependencies["auditLogging"]>>;
type MemberAuthDependency = MockedMethods<ApiServerDependencies["memberAuth"]>;
type WebhookManagementDependency = MockedMethods<
  NonNullable<ApiServerDependencies["webhookManagement"]>
>;
type WebhookTestingDependency = MockedMethods<NonNullable<ApiServerDependencies["webhookTesting"]>>;
type ProjectManagementDependency = MockedMethods<
  NonNullable<ApiServerDependencies["projectManagement"]>
>;
type BillingManagementDependency = MockedMethods<
  NonNullable<ApiServerDependencies["billingManagement"]>
>;

export const defaultProjectAccess = {
  project_id: "00000000-0000-4000-8000-000000000001",
  organization_id: "org_123",
  owner_user_id: "usr_owner",
  owner_email: "owner@example.com",
  relationship: "owned",
  effective_role: "owner",
  organization_plan: "team"
} as const;

export function createWebhookRouteServer(
  overrides: {
    authRateLimiter?: Partial<AuthRateLimiterDependency>;
    auditLogging?: AuditLoggingDependency | undefined;
    memberAuth?: MemberAuthDependency | undefined;
    projectManagement?: ProjectManagementDependency | undefined;
    webhookManagement?: WebhookManagementDependency | undefined;
    webhookTesting?: WebhookTestingDependency | undefined;
    billingManagement?: BillingManagementDependency | undefined;
    operationalEmailDelivery?: ApiServerDependencies["operationalEmailDelivery"];
  } = {}
): ReturnType<typeof createApiServer> {
  const hasWebhookManagementOverride = Object.prototype.hasOwnProperty.call(
    overrides,
    "webhookManagement"
  );

  return createApiServer({
    ingestionPersistence: {
      persistAndEnqueue: vi.fn()
    },
    ingestionMetadata: {
      resolveProjectByTokenHash: vi.fn()
    },
    ...(overrides.authRateLimiter === undefined
      ? {}
      : {
          authRateLimiter: {
            claimRequest:
              overrides.authRateLimiter.claimRequest ??
              vi.fn().mockResolvedValue({
                allowed: true,
                limit: 30,
                remaining: 29,
                retry_after_ms: 0
              })
          }
        }),
    memberAuth:
      overrides.memberAuth ??
      mockedObject<ApiServerDependencies["memberAuth"]>({
        resolveMemberByTokenHash: vi
          .fn()
          .mockResolvedValue({ member_id: "usr_123", organization_id: "org_123" })
      }),
    projectManagement:
      overrides.projectManagement ??
      mockedObject<NonNullable<ApiServerDependencies["projectManagement"]>>({
        resolveProjectAccessForUser: vi.fn().mockResolvedValue(defaultProjectAccess),
        listProjectsForUser: vi.fn().mockResolvedValue([]),
        createProjectForUser: vi.fn().mockResolvedValue(null),
        updateProjectForUser: vi.fn().mockResolvedValue(null),
        deleteProjectForUser: vi.fn().mockResolvedValue(null)
      }),
    tokenManagement: mockedObject<ApiServerDependencies["tokenManagement"]>({
      listProjectTokensForOrganization: vi.fn().mockResolvedValue([]),
      createProjectTokenForOrganization: vi.fn().mockResolvedValue(null),
      revokeProjectTokenForOrganization: vi.fn().mockResolvedValue(null),
      listMemberTokensForOrganization: vi.fn().mockResolvedValue([]),
      createMemberTokenForOrganization: vi.fn().mockResolvedValue(null),
      revokeMemberTokenForOrganization: vi.fn().mockResolvedValue(null)
    }),
    incidentRetrieval: {
      listIncidentsForOrganization: vi.fn().mockResolvedValue([]),
      getIncidentForOrganization: vi.fn().mockResolvedValue(null),
      listIncidentLogsForOrganization: vi.fn().mockResolvedValue([])
    },
    objectStoreReader: {
      getObject: vi.fn()
    },
    ...(overrides.billingManagement === undefined
      ? {}
      : { billingManagement: overrides.billingManagement }),
    ...(overrides.operationalEmailDelivery === undefined
      ? {}
      : { operationalEmailDelivery: overrides.operationalEmailDelivery }),
    webhookDelivery: {
      listDeliveriesForWebhookInOrganization: vi.fn().mockResolvedValue({ deliveries: [] }),
      retryDeliveryForOrganization: vi.fn().mockResolvedValue(null)
    },
    ...(overrides.auditLogging === undefined ? {} : { auditLogging: overrides.auditLogging }),
    webhookTesting:
      overrides.webhookTesting ??
      mockedObject<NonNullable<ApiServerDependencies["webhookTesting"]>>({
        triggerTestDelivery: vi.fn().mockResolvedValue(null)
      }),
    webhookManagement: hasWebhookManagementOverride
      ? overrides.webhookManagement
      : mockedObject<NonNullable<ApiServerDependencies["webhookManagement"]>>({
          listWebhooksForOrganization: vi.fn().mockResolvedValue([]),
          createWebhookForOrganization: vi.fn().mockResolvedValue(null),
          getWebhookForOrganization: vi.fn().mockResolvedValue(null),
          updateWebhookForOrganization: vi.fn().mockResolvedValue(null),
          deleteWebhookForOrganization: vi.fn().mockResolvedValue(null)
        })
  });
}
