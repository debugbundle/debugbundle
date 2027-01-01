import { hashToken } from "../../../packages/auth/src/index.js";
import { previewSecurityWatch } from "../../../packages/event-normalizer/src/security-watch.js";
import {
  CustomMcpToolError,
  type CustomHostedExtendedOperation
} from "../../../packages/mcp-core/src/index.js";
import {
  ImprovementSettingsUpdateSchema,
  PRESET_DEFAULTS,
  getDefaultPreset,
  getTierCapabilities,
  resolvePolicy
} from "../../../packages/shared-types/src/index.js";
import {
  SecurityPreviewSchema,
  SecurityRouteScopeSchema
} from "../../../packages/shared-types/src/security-events.js";
import {
  projectEvidenceView,
  projectImprovementView
} from "../../../packages/storage/src/project-evidence-projection.js";
import { ProjectProbeAllowanceError } from "../../../packages/storage/src/project-probe-errors.js";

import {
  auditCustomMcpAction,
  buildCustomJobInitiator,
  optBool,
  optNum,
  optStr,
  requireCustomProjectAccess,
  str,
  type CustomMcpOperationsDeps
} from "./custom-mcp-ops-context.js";

const MAX_SNOOZE_MS = 365 * 24 * 60 * 60 * 1_000;

export function createCustomMcpIncidentWriteOperations(
  deps: CustomMcpOperationsDeps
): Record<
  "manage_incident" | "manage_improvement" | "manage_probe" | "manage_security_finding",
  CustomHostedExtendedOperation
> {
  const { dependencies } = deps;

  return {
    async manage_incident({ principal, input }) {
      const action = str(input, "action");

      if (action === "resolve" || action === "reopen" || action === "regenerate_bundle") {
        const incidentId = str(input, "incidentId");
        const existing = await dependencies.incidentRetrieval.getIncidentForOrganization({
          organization_id: principal.organizationId,
          incident_id: incidentId,
          user_id: principal.userId,
          include_organization_grants: true
        });
        if (existing === null) {
          throw new CustomMcpToolError("custom_mcp_incident_not_found");
        }
        const access = await requireCustomProjectAccess(
          deps,
          principal,
          existing.project_id,
          "write",
          {
            allowConsolidatedWrite: true
          }
        );

        if (action === "regenerate_bundle") {
          if (dependencies.bundleRegeneration === undefined) {
            throw new CustomMcpToolError(
              "custom_mcp_unavailable",
              "Bundle regeneration unavailable."
            );
          }
          const initiator = buildCustomJobInitiator(deps, principal);
          const queued = await dependencies.bundleRegeneration.requestRegeneration({
            ...(initiator === undefined ? {} : { initiating_authority: initiator }),
            organization_id: access.organization_id,
            project_id: existing.project_id,
            incident_id: incidentId
          });
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "incident.bundle_regenerate",
            targetType: "incident",
            targetId: incidentId,
            status: queued ? "success" : "failure",
            tool: "manage_incident",
            metadata: { project_id: existing.project_id }
          });
          return { incident_id: incidentId, queued };
        }

        if (action === "resolve") {
          if (dependencies.incidentRetrieval.resolveIncidentForOrganization === undefined) {
            throw new CustomMcpToolError("custom_mcp_unavailable");
          }
          const updated = await dependencies.incidentRetrieval.resolveIncidentForOrganization({
            organization_id: access.organization_id,
            incident_id: incidentId,
            user_id: principal.userId,
            include_organization_grants: true,
            resolved_by_member_id: principal.userId,
            resolved_at: new Date().toISOString()
          });
          if (updated === null) {
            throw new CustomMcpToolError("custom_mcp_incident_not_found");
          }
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "incident.resolve",
            targetType: "incident",
            targetId: incidentId,
            status: "success",
            tool: "manage_incident",
            metadata: { project_id: existing.project_id }
          });
          return { incident: projectEvidenceView(updated) };
        }

        if (dependencies.incidentRetrieval.reopenIncidentForOrganization === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const updated = await dependencies.incidentRetrieval.reopenIncidentForOrganization({
          organization_id: access.organization_id,
          incident_id: incidentId,
          user_id: principal.userId,
          include_organization_grants: true
        });
        if (updated === null) {
          throw new CustomMcpToolError("custom_mcp_incident_not_found");
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "incident.reopen",
          targetType: "incident",
          targetId: incidentId,
          status: "success",
          tool: "manage_incident",
          metadata: { project_id: existing.project_id }
        });
        return { incident: projectEvidenceView(updated) };
      }

      if (action === "resolve_many" || action === "reopen_many") {
        const rawIds = input["incidentIds"];
        if (!Array.isArray(rawIds) || rawIds.length === 0) {
          throw new CustomMcpToolError("custom_mcp_invalid_input", "incidentIds is required.");
        }
        const incidentIds = [
          ...new Set(rawIds.filter((id): id is string => typeof id === "string"))
        ];
        const found = await Promise.all(
          incidentIds.map((id) =>
            dependencies.incidentRetrieval.getIncidentForOrganization({
              organization_id: principal.organizationId,
              incident_id: id,
              user_id: principal.userId,
              include_organization_grants: true
            })
          )
        );
        if (found.some((item) => item === null)) {
          throw new CustomMcpToolError("custom_mcp_incident_not_found");
        }
        for (const item of found) {
          await requireCustomProjectAccess(deps, principal, item!.project_id, "write", {
            allowConsolidatedWrite: true
          });
        }
        const updated =
          action === "resolve_many"
            ? await dependencies.incidentRetrieval.resolveIncidentsForOrganization?.({
                organization_id: principal.organizationId,
                incident_ids: incidentIds,
                user_id: principal.userId,
                include_organization_grants: true,
                resolved_by_member_id: principal.userId,
                resolved_at: new Date().toISOString()
              })
            : await dependencies.incidentRetrieval.reopenIncidentsForOrganization?.({
                organization_id: principal.organizationId,
                incident_ids: incidentIds,
                user_id: principal.userId,
                include_organization_grants: true
              });
        if (updated === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: principal.organizationId,
          action: action === "resolve_many" ? "incident.resolve_many" : "incident.reopen_many",
          targetType: "incident",
          targetId: null,
          status: "success",
          tool: "manage_incident",
          metadata: { count: updated.length }
        });
        return {
          updated_count: updated.length,
          incidents: updated.map((item) => projectEvidenceView(item))
        };
      }

      throw new CustomMcpToolError(
        "custom_mcp_invalid_input",
        "Unsupported manage_incident action."
      );
    },

    async manage_improvement({ principal, input }) {
      const action = str(input, "action");

      if (action === "update_settings") {
        const projectId = str(input, "projectId");
        const access = await requireCustomProjectAccess(
          deps,
          principal,
          projectId,
          "manage_settings"
        );
        if (!getTierCapabilities(access.organization_plan).cloud_improvement_bundles) {
          throw new CustomMcpToolError("custom_mcp_upgrade_required");
        }
        const candidate: Record<string, unknown> = {};
        const enabled = optBool(input, "automatedImprovementBundlesEnabled");
        const sensitivity = optStr(input, "improvementBundleSensitivity");
        if (enabled !== undefined) candidate["automated_improvement_bundles_enabled"] = enabled;
        if (sensitivity !== undefined) candidate["improvement_bundle_sensitivity"] = sensitivity;
        const parsed = ImprovementSettingsUpdateSchema.safeParse(candidate);
        if (!parsed.success || Object.keys(parsed.data).length === 0) {
          throw new CustomMcpToolError(
            "custom_mcp_invalid_input",
            "Provide at least one setting to update."
          );
        }
        const updated =
          await dependencies.improvementSettingsManagement?.updateImprovementSettingsForProject({
            organization_id: access.organization_id,
            project_id: projectId,
            update: parsed.data
          });
        if (updated === null || updated === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "improvement_settings.update",
          targetType: "project",
          targetId: projectId,
          status: "success",
          tool: "manage_improvement",
          metadata: { update_keys: Object.keys(parsed.data) }
        });
        return { project_id: projectId, settings: updated };
      }

      const improvementId = str(input, "improvementId");
      const mgmt = dependencies.improvementManagement;
      if (mgmt === undefined) {
        throw new CustomMcpToolError("custom_mcp_unavailable");
      }
      const existing = await mgmt.getImprovementForOrganization({
        organization_id: principal.organizationId,
        improvement_id: improvementId,
        user_id: principal.userId,
        include_organization_grants: true
      });
      if (existing === null) {
        throw new CustomMcpToolError("custom_mcp_not_found", "Improvement not found.");
      }
      const access = await requireCustomProjectAccess(
        deps,
        principal,
        existing.project_id,
        "write",
        {
          allowConsolidatedWrite: true
        }
      );

      let updated = null;
      if (action === "resolve") {
        updated = await mgmt.resolveImprovementForOrganization?.({
          organization_id: access.organization_id,
          improvement_id: improvementId,
          user_id: principal.userId,
          include_organization_grants: true,
          resolved_by_member_id: principal.userId,
          resolved_at: new Date().toISOString()
        });
      } else if (action === "reopen") {
        updated = await mgmt.reopenImprovementForOrganization?.({
          organization_id: access.organization_id,
          improvement_id: improvementId,
          user_id: principal.userId,
          include_organization_grants: true
        });
      } else if (action === "snooze") {
        const snoozedUntil = str(input, "snoozedUntil");
        updated = await mgmt.snoozeImprovementForOrganization?.({
          organization_id: access.organization_id,
          improvement_id: improvementId,
          user_id: principal.userId,
          include_organization_grants: true,
          snoozed_until: snoozedUntil
        });
      } else {
        throw new CustomMcpToolError("custom_mcp_invalid_input");
      }

      if (updated === null || updated === undefined) {
        throw new CustomMcpToolError("custom_mcp_not_found");
      }
      await auditCustomMcpAction(deps, principal, {
        organizationId: access.organization_id,
        action: `improvement.${action}`,
        targetType: "improvement",
        targetId: improvementId,
        status: "success",
        tool: "manage_improvement",
        metadata: { project_id: existing.project_id }
      });
      return { improvement: projectImprovementView(updated) };
    },

    async manage_probe({ principal, input }) {
      const action = str(input, "action");
      const projectId = str(input, "projectId");
      const access = await requireCustomProjectAccess(deps, principal, projectId, "write", {
        allowConsolidatedWrite: true
      });
      const probes = dependencies.probeManagement;
      if (probes === undefined) {
        throw new CustomMcpToolError("custom_mcp_unavailable", "Remote probes are unavailable.");
      }

      if (action === "activate") {
        if (!getTierCapabilities(access.organization_plan).remote_probes) {
          throw new CustomMcpToolError("custom_mcp_upgrade_required");
        }
        const labelPattern = str(input, "labelPattern");
        const service = optStr(input, "service") ?? "*";
        const environment = optStr(input, "environment") ?? "*";
        const ttlSeconds = optNum(input, "ttlSeconds") ?? 900;
        const nowMs = Date.now();
        if (
          !dependencies.atomicMonthlyProbeAdmission &&
          dependencies.billingManagement !== undefined
        ) {
          const billingSummary =
            await dependencies.billingManagement.getBillingSummaryForOrganization({
              organization_id: access.organization_id,
              now: new Date(nowMs).toISOString()
            });
          if (billingSummary !== null && !getTierCapabilities(billingSummary.plan).remote_probes) {
            throw new CustomMcpToolError("custom_mcp_upgrade_required");
          }
          const allowance = billingSummary?.allowances.monthly_remote_activations;
          if (
            billingSummary !== null &&
            allowance !== undefined &&
            allowance.used + 1 > allowance.limit
          ) {
            throw new CustomMcpToolError("custom_mcp_monthly_quota_exceeded");
          }
        }
        let created;
        try {
          created = await probes.createProbeActivationForProjectInOrganization({
            organization_id: access.organization_id,
            project_id: projectId,
            ...(dependencies.atomicMonthlyProbeAdmission
              ? { enforce_monthly_allowance: true as const }
              : {}),
            created_by_member_id: principal.userId,
            label_pattern: labelPattern,
            service,
            environment,
            expires_at: new Date(nowMs + ttlSeconds * 1_000).toISOString(),
            trigger_expires_at: new Date(nowMs + ttlSeconds * 1_000).toISOString()
          });
        } catch (error) {
          if (error instanceof ProjectProbeAllowanceError) {
            throw new CustomMcpToolError("custom_mcp_monthly_quota_exceeded");
          }
          throw error;
        }
        if (created === null) {
          throw new CustomMcpToolError("custom_mcp_project_not_found");
        }
        if (!getTierCapabilities(created.organization_plan).remote_probes) {
          throw new CustomMcpToolError("custom_mcp_upgrade_required");
        }
        if (created.concurrent_limit_exceeded) {
          throw new CustomMcpToolError("custom_mcp_concurrent_activation_limit");
        }
        await dependencies.cdnPurge?.(projectId);
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "probe.activate",
          targetType: "probe",
          targetId: created.activation.activation_id,
          status: "success",
          tool: "manage_probe",
          metadata: { project_id: projectId, service, environment, ttl_seconds: ttlSeconds }
        });
        // Never leak raw trigger_token into third-party LLM transcripts (SEC-23a).
        return {
          activation: created.activation,
          note: "Probe activated for automatic SDK matching. Raw trigger tokens are withheld over remote MCP."
        };
      }

      if (action === "deactivate") {
        const activationId = str(input, "activationId");
        const deactivated = await probes.deactivateProbeActivationForProjectInOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          activation_id: activationId,
          actor_user_id: principal.userId,
          deactivated_at: new Date().toISOString()
        });
        if (deactivated === null) {
          throw new CustomMcpToolError("custom_mcp_not_found", "Probe activation not found.");
        }
        await dependencies.cdnPurge?.(projectId);
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "probe.deactivate",
          targetType: "probe",
          targetId: activationId,
          status: "success",
          tool: "manage_probe",
          metadata: { project_id: projectId }
        });
        return { deactivated: deactivated.deactivated };
      }

      throw new CustomMcpToolError("custom_mcp_invalid_input");
    },

    async manage_security_finding({ principal, input }) {
      const action = str(input, "action");
      const projectId = str(input, "projectId");
      const access = await requireCustomProjectAccess(
        deps,
        principal,
        projectId,
        action === "preview_watch" ? "read" : "write",
        { requireCanonicalProject: true }
      );
      const store = dependencies.security;
      if (store === undefined) {
        throw new CustomMcpToolError(
          "custom_mcp_unavailable",
          "Security monitoring is unavailable."
        );
      }

      if (action === "preview_watch") {
        const parsedScope = SecurityRouteScopeSchema.safeParse(input["watchScope"]);
        if (!parsedScope.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input", "Valid watchScope is required.");
        }
        if (!dependencies.capturePolicyManagement || !dependencies.captureRuleManagement) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const stored = await dependencies.capturePolicyManagement.getCapturePolicyForProject({
          organization_id: access.organization_id,
          project_id: projectId
        });
        const preset = getDefaultPreset(access.organization_plan);
        const resolved = stored ? resolvePolicy(stored) : { preset, ...PRESET_DEFAULTS[preset] };
        const rules = await dependencies.captureRuleManagement.listActiveCaptureRulesForProject({
          project_id: projectId,
          now: new Date().toISOString()
        });
        const evaluation = previewSecurityWatch(projectId, parsedScope.data, resolved, rules);
        const coverage =
          (await dependencies.readAlertCoverage?.({
            project_id: projectId,
            organization_id: access.organization_id,
            service: parsedScope.data.service,
            environment: parsedScope.data.environment,
            severity: "high",
            original_service_only: true
          })) ?? null;
        const incidentStatus = await store.incidentStatus(
          projectId,
          parsedScope.data,
          evaluation.fingerprint.value
        );
        return {
          preview: SecurityPreviewSchema.parse({
            ...evaluation,
            incident_status: incidentStatus,
            coverage,
            preview_id: hashToken(
              JSON.stringify({ project: projectId, scope: parsedScope.data, evaluation, coverage })
            )
          })
        };
      }

      let payload: Record<string, unknown>;
      let metadata: Record<string, unknown> = {};
      if (action === "resolve") {
        const id = str(input, "findingId");
        const res = await store.resolve(projectId, [id], principal.userId);
        if (res.matched === 0) throw new CustomMcpToolError("custom_mcp_finding_not_found");
        payload = { ok: true, updated: res.updated };
        metadata = { finding_id: id, updated: res.updated };
      } else if (action === "resolve_many") {
        const ids = Array.isArray(input["findingIds"]) ? (input["findingIds"] as string[]) : [];
        if (ids.length === 0) throw new CustomMcpToolError("custom_mcp_invalid_input");
        const res = await store.resolve(projectId, ids, principal.userId);
        payload = { ok: true, updated: res.updated };
        metadata = { count: ids.length, updated: res.updated };
      } else if (action === "reopen") {
        const id = str(input, "findingId");
        const res = await store.reopen(projectId, [id]);
        if (res.matched === 0) throw new CustomMcpToolError("custom_mcp_finding_not_found");
        payload = { ok: true, updated: res.updated };
        metadata = { finding_id: id, updated: res.updated };
      } else if (action === "reopen_many") {
        const ids = Array.isArray(input["findingIds"]) ? (input["findingIds"] as string[]) : [];
        if (ids.length === 0) throw new CustomMcpToolError("custom_mcp_invalid_input");
        const res = await store.reopen(projectId, ids);
        payload = { ok: true, updated: res.updated };
        metadata = { count: ids.length, updated: res.updated };
      } else if (action === "expect") {
        const id = str(input, "findingId");
        const ok = await store.expect(projectId, id, principal.userId);
        if (!ok) throw new CustomMcpToolError("custom_mcp_finding_not_found");
        payload = { ok: true };
        metadata = { finding_id: id };
      } else if (action === "snooze") {
        const id = str(input, "findingId");
        const snoozedUntil = str(input, "snoozedUntil");
        const targetMs = Date.parse(snoozedUntil);
        const nowMs = Date.now();
        if (!Number.isFinite(targetMs) || targetMs <= nowMs || targetMs - nowMs > MAX_SNOOZE_MS) {
          throw new CustomMcpToolError(
            "custom_mcp_invalid_input",
            "snoozedUntil must be within 365 days in the future."
          );
        }
        const ok = await store.snooze(projectId, id, snoozedUntil);
        if (!ok) throw new CustomMcpToolError("custom_mcp_finding_not_found");
        payload = { ok: true, snoozed_until: snoozedUntil };
        metadata = { finding_id: id, snoozed_until: snoozedUntil };
      } else {
        throw new CustomMcpToolError("custom_mcp_invalid_input");
      }

      await auditCustomMcpAction(deps, principal, {
        organizationId: access.organization_id,
        action: `security.${action}`,
        targetType: "project",
        targetId: projectId,
        status: "success",
        tool: "manage_security_finding",
        metadata
      });
      return payload;
    }
  };
}
