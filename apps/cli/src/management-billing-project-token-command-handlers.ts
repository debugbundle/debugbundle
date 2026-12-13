import { handleBillingPlanChange } from "./billing-plan-change-command.js";
import { handleBillingOfferChange } from "./billing-offer-change-command.js";
import {
  cancelBillingCapacityReductionWithAuthCommand as defaultCancelBillingCapacityReductionCommand,
  getBillingSummaryWithAuthCommand as defaultGetBillingSummaryCommand,
  increaseBillingCapacityWithAuthCommand as defaultIncreaseBillingCapacityCommand,
  scheduleBillingCapacityReductionWithAuthCommand as defaultScheduleBillingCapacityReductionCommand,
  startBillingTrialWithAuthCommand as defaultStartBillingTrialCommand,
  switchBillingTrialPlanWithAuthCommand as defaultSwitchBillingTrialPlanCommand
} from "./billing-commands.js";
import {
  cancelInviteWithAuthCommand as defaultCancelInviteCommand,
  resendInviteWithAuthCommand as defaultResendInviteCommand,
  inviteMemberWithAuthCommand as defaultInviteMemberCommand,
  leaveProjectWithAuthCommand as defaultLeaveProjectCommand,
  listInvitesWithAuthCommand as defaultListInvitesCommand,
  listMembersWithAuthCommand as defaultListMembersCommand,
  removeMemberWithAuthCommand as defaultRemoveMemberCommand,
  updateMemberRoleWithAuthCommand as defaultUpdateMemberRoleCommand
} from "./member-commands.js";
import {
  createProjectWithAuthCommand as defaultCreateProjectCommand,
  deleteProjectWithAuthCommand as defaultDeleteProjectCommand,
  listProjectsWithAuthCommand as defaultListProjectsCommand,
  updateProjectWithAuthCommand as defaultUpdateProjectCommand
} from "./project-commands.js";
import {
  PROJECT_COLOR_TAG_VALUES,
  MemberTokenScopeDeclarationSchema,
  type ProjectColorTag
} from "../../../packages/shared-types/src/index.js";
import {
  appendCommonAuthOptions,
  CliInputError,
  ensureNoExtraPositionals,
  expectNoUnknownOptions,
  readBooleanOption,
  readIntegerOption,
  readLimitOption,
  readStringListOption,
  readStringOption,
  requirePositional,
  type ParsedArgv
} from "./argv-helpers.js";
import type {
  ManagementCommandDependencies,
  CliCommandResult
} from "./management-command-dependencies.js";
import {
  agentTokenWithAuthCommand,
  createMemberTokenWithAuthCommand as defaultCreateMemberTokenCommand,
  createProjectTokenWithAuthCommand as defaultCreateProjectTokenCommand,
  listMemberTokensWithAuthCommand as defaultListMemberTokensCommand,
  listProjectTokensWithAuthCommand as defaultListProjectTokensCommand,
  revokeMemberTokenWithAuthCommand as defaultRevokeMemberTokenCommand,
  revokeProjectTokenWithAuthCommand as defaultRevokeProjectTokenCommand
} from "./token-commands.js";

function readProjectColorTagOption(parsedArgv: ParsedArgv): ProjectColorTag | undefined {
  const colorTag = readStringOption(parsedArgv, "color-tag");
  if (colorTag === undefined) {
    return undefined;
  }

  if (PROJECT_COLOR_TAG_VALUES.includes(colorTag as ProjectColorTag)) {
    return colorTag as ProjectColorTag;
  }

  throw new CliInputError("Invalid value for --color-tag.");
}

export async function handleBillingCommand(
  parsedArgv: ParsedArgv,
  dependencies: ManagementCommandDependencies
): Promise<CliCommandResult> {
  const action = requirePositional(parsedArgv, 1, "action");

  if (action === "plan-change") return handleBillingPlanChange(parsedArgv);
  if (action === "offer-change") return handleBillingOfferChange(parsedArgv);

  if (action === "get") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json"]);
    ensureNoExtraPositionals(parsedArgv, 2);

    return await (dependencies.getBillingSummaryCommand ?? defaultGetBillingSummaryCommand)(
      appendCommonAuthOptions(parsedArgv, {})
    );
  }

  if (action === "trial") {
    const trialAction = requirePositional(parsedArgv, 2, "trial-action");
    if (trialAction !== "start" && trialAction !== "switch") {
      throw new CliInputError("Unknown billing trial command.");
    }

    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "plan"]);
    ensureNoExtraPositionals(parsedArgv, 3);

    const targetPlan = readStringOption(parsedArgv, "plan");
    if (targetPlan !== "solo" && targetPlan !== "team" && targetPlan !== "business") {
      throw new CliInputError("Missing required option --plan.");
    }

    if (trialAction === "switch") {
      return await (
        dependencies.switchBillingTrialPlanCommand ?? defaultSwitchBillingTrialPlanCommand
      )(
        appendCommonAuthOptions(parsedArgv, {
          targetPlan
        })
      );
    }

    return await (dependencies.startBillingTrialCommand ?? defaultStartBillingTrialCommand)(
      appendCommonAuthOptions(parsedArgv, {
        targetPlan
      })
    );
  }

  if (action !== "capacity") {
    throw new CliInputError("Unknown billing command.");
  }

  const capacityAction = requirePositional(parsedArgv, 2, "capacity-action");

  if (capacityAction === "increase") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "target-additional-capacity-units"]);
    ensureNoExtraPositionals(parsedArgv, 3);

    const targetAdditionalCapacityUnits = readIntegerOption(
      parsedArgv,
      "target-additional-capacity-units"
    );
    if (targetAdditionalCapacityUnits === undefined) {
      throw new CliInputError("Missing required option --target-additional-capacity-units.");
    }

    return await (
      dependencies.increaseBillingCapacityCommand ?? defaultIncreaseBillingCapacityCommand
    )(appendCommonAuthOptions(parsedArgv, { targetAdditionalCapacityUnits }));
  }

  if (capacityAction === "schedule-reduction") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "target-additional-capacity-units"]);
    ensureNoExtraPositionals(parsedArgv, 3);

    const targetAdditionalCapacityUnits = readIntegerOption(
      parsedArgv,
      "target-additional-capacity-units"
    );
    if (targetAdditionalCapacityUnits === undefined) {
      throw new CliInputError("Missing required option --target-additional-capacity-units.");
    }

    return await (
      dependencies.scheduleBillingCapacityReductionCommand ??
      defaultScheduleBillingCapacityReductionCommand
    )(appendCommonAuthOptions(parsedArgv, { targetAdditionalCapacityUnits }));
  }

  if (capacityAction === "cancel-reduction") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json"]);
    ensureNoExtraPositionals(parsedArgv, 3);

    return await (
      dependencies.cancelBillingCapacityReductionCommand ??
      defaultCancelBillingCapacityReductionCommand
    )(appendCommonAuthOptions(parsedArgv, {}));
  }

  throw new CliInputError("Unknown billing capacity command.");
}

export async function handleProjectCommand(
  parsedArgv: ParsedArgv,
  dependencies: ManagementCommandDependencies
): Promise<CliCommandResult> {
  const action = requirePositional(parsedArgv, 1, "action");

  if (action === "members") {
    const membersAction = requirePositional(parsedArgv, 2, "members-action");
    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }

    if (membersAction === "list") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id"]);
      ensureNoExtraPositionals(parsedArgv, 3);
      return await (dependencies.listMembersCommand ?? defaultListMembersCommand)(
        appendCommonAuthOptions(parsedArgv, { projectId })
      );
    }

    if (membersAction === "invites") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id"]);
      ensureNoExtraPositionals(parsedArgv, 3);
      return await (dependencies.listInvitesCommand ?? defaultListInvitesCommand)(
        appendCommonAuthOptions(parsedArgv, { projectId })
      );
    }

    if (membersAction === "invite") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id", "email", "role"]);
      ensureNoExtraPositionals(parsedArgv, 3);
      const email = readStringOption(parsedArgv, "email");
      if (email === undefined) {
        throw new CliInputError("Missing required option --email.");
      }
      const role = readStringOption(parsedArgv, "role");
      if (role === undefined) {
        throw new CliInputError("Missing required option --role.");
      }
      return await (dependencies.inviteMemberCommand ?? defaultInviteMemberCommand)(
        appendCommonAuthOptions(parsedArgv, { projectId, email, role })
      );
    }

    if (membersAction === "cancel-invite" || membersAction === "resend-invite") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id"]);
      ensureNoExtraPositionals(parsedArgv, 4);
      const run = membersAction === "resend-invite"
        ? dependencies.resendInviteCommand ?? defaultResendInviteCommand
        : dependencies.cancelInviteCommand ?? defaultCancelInviteCommand;
      return await run(
        appendCommonAuthOptions(parsedArgv, {
          projectId,
          inviteId: requirePositional(parsedArgv, 3, "invite-id")
        })
      );
    }

    if (membersAction === "update-role") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id", "role"]);
      ensureNoExtraPositionals(parsedArgv, 4);
      const role = readStringOption(parsedArgv, "role");
      if (role === undefined) {
        throw new CliInputError("Missing required option --role.");
      }
      return await (dependencies.updateMemberRoleCommand ?? defaultUpdateMemberRoleCommand)(
        appendCommonAuthOptions(parsedArgv, {
          projectId,
          userId: requirePositional(parsedArgv, 3, "user-id"),
          role
        })
      );
    }

    if (membersAction === "remove") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id"]);
      ensureNoExtraPositionals(parsedArgv, 4);
      return await (dependencies.removeMemberCommand ?? defaultRemoveMemberCommand)(
        appendCommonAuthOptions(parsedArgv, {
          projectId,
          userId: requirePositional(parsedArgv, 3, "user-id")
        })
      );
    }

    if (membersAction === "leave") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id"]);
      ensureNoExtraPositionals(parsedArgv, 3);
      return await (dependencies.leaveProjectCommand ?? defaultLeaveProjectCommand)(
        appendCommonAuthOptions(parsedArgv, {
          projectId
        })
      );
    }

    throw new CliInputError("Unknown project members command.");
  }

  if (action === "list") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "limit", "project-id"]);
    ensureNoExtraPositionals(parsedArgv, 2);

    const input = appendCommonAuthOptions(
      parsedArgv,
      {} as {
        limit?: number;
        projectId?: string;
        authFilePath?: string;
        json?: boolean;
      }
    );
    const limit = readLimitOption(parsedArgv);
    if (limit !== undefined) {
      input.limit = limit;
    }

    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId !== undefined) input.projectId = projectId;
    return await (dependencies.listProjectsCommand ?? defaultListProjectsCommand)(input);
  }

  if (action === "create") {
    expectNoUnknownOptions(parsedArgv, [
      "auth-file",
      "json",
      "name",
      "slug",
      "environment-default",
      "color-tag"
    ]);
    ensureNoExtraPositionals(parsedArgv, 2);

    const name = readStringOption(parsedArgv, "name");
    if (name === undefined) {
      throw new CliInputError("Missing required option --name.");
    }
    const slug = readStringOption(parsedArgv, "slug");
    if (slug === undefined) {
      throw new CliInputError("Missing required option --slug.");
    }

    const input = appendCommonAuthOptions(parsedArgv, { name, slug } as {
      name: string;
      slug: string;
      environmentDefault?: string;
      colorTag?: ProjectColorTag | null;
      authFilePath?: string;
      json?: boolean;
    });
    const environmentDefault = readStringOption(parsedArgv, "environment-default");
    if (environmentDefault !== undefined) {
      input.environmentDefault = environmentDefault;
    }
    const colorTag = readProjectColorTagOption(parsedArgv);
    if (colorTag !== undefined) {
      input.colorTag = colorTag;
    }

    return await (dependencies.createProjectCommand ?? defaultCreateProjectCommand)(input);
  }

  if (action === "update") {
    expectNoUnknownOptions(parsedArgv, [
      "auth-file",
      "json",
      "name",
      "slug",
      "environment-default",
      "color-tag",
      "clear-color-tag"
    ]);
    ensureNoExtraPositionals(parsedArgv, 3);

    const input = appendCommonAuthOptions(parsedArgv, {
      projectId: requirePositional(parsedArgv, 2, "project-id")
    } as {
      projectId: string;
      name?: string;
      slug?: string;
      environmentDefault?: string;
      colorTag?: ProjectColorTag | null;
      authFilePath?: string;
      json?: boolean;
    });
    const name = readStringOption(parsedArgv, "name");
    if (name !== undefined) {
      input.name = name;
    }
    const slug = readStringOption(parsedArgv, "slug");
    if (slug !== undefined) {
      input.slug = slug;
    }
    const environmentDefault = readStringOption(parsedArgv, "environment-default");
    if (environmentDefault !== undefined) {
      input.environmentDefault = environmentDefault;
    }
    if (readBooleanOption(parsedArgv, "clear-color-tag") === true) {
      if (readStringOption(parsedArgv, "color-tag") !== undefined) {
        throw new CliInputError("Use either --color-tag or --clear-color-tag.");
      }
      input.colorTag = null;
    } else {
      const colorTag = readProjectColorTagOption(parsedArgv);
      if (colorTag !== undefined) {
        input.colorTag = colorTag;
      }
    }

    if (
      input.name === undefined &&
      input.slug === undefined &&
      input.environmentDefault === undefined &&
      input.colorTag === undefined
    ) {
      throw new CliInputError("At least one project field must be provided.");
    }

    return await (dependencies.updateProjectCommand ?? defaultUpdateProjectCommand)(input);
  }

  if (action === "delete") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json"]);
    ensureNoExtraPositionals(parsedArgv, 3);

    return await (dependencies.deleteProjectCommand ?? defaultDeleteProjectCommand)(
      appendCommonAuthOptions(parsedArgv, {
        projectId: requirePositional(parsedArgv, 2, "project-id")
      })
    );
  }

  throw new CliInputError("Unknown project command.");
}

export async function handleTokenCommand(
  parsedArgv: ParsedArgv,
  dependencies: ManagementCommandDependencies
): Promise<CliCommandResult> {
  const scope = requirePositional(parsedArgv, 1, "scope");
  const action = requirePositional(parsedArgv, 2, "action");

  if (scope === "agent") {
    if (action === "list") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json"]);
      ensureNoExtraPositionals(parsedArgv, 4);
      return agentTokenWithAuthCommand(
        appendCommonAuthOptions(parsedArgv, {
          action,
          projectId: requirePositional(parsedArgv, 3, "project-id")
        })
      );
    }
    if (action === "create") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "label", "expires-at"]);
      ensureNoExtraPositionals(parsedArgv, 4);
      const label = readStringOption(parsedArgv, "label");
      if (label === undefined) throw new CliInputError("Missing required option --label.");
      const expiresAt = readStringOption(parsedArgv, "expires-at");
      return agentTokenWithAuthCommand(
        appendCommonAuthOptions(parsedArgv, {
          action,
          projectId: requirePositional(parsedArgv, 3, "project-id"),
          label,
          ...(expiresAt === undefined ? {} : { expiresAt })
        })
      );
    }
    if (action === "revoke") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json"]);
      ensureNoExtraPositionals(parsedArgv, 5);
      return agentTokenWithAuthCommand(
        appendCommonAuthOptions(parsedArgv, {
          action,
          projectId: requirePositional(parsedArgv, 3, "project-id"),
          tokenId: requirePositional(parsedArgv, 4, "token-id")
        })
      );
    }
  }

  if (scope === "project") {
    if (action === "list") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "limit"]);
      ensureNoExtraPositionals(parsedArgv, 4);

      const input = appendCommonAuthOptions(parsedArgv, {
        projectId: requirePositional(parsedArgv, 3, "project-id")
      } as {
        projectId: string;
        limit?: number;
        authFilePath?: string;
        json?: boolean;
      });
      const limit = readLimitOption(parsedArgv);
      if (limit !== undefined) {
        input.limit = limit;
      }

      return await (dependencies.listProjectTokensCommand ?? defaultListProjectTokensCommand)(
        input
      );
    }

    if (action === "create") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "label", "allowed-origin"]);
      ensureNoExtraPositionals(parsedArgv, 4);

      const label = readStringOption(parsedArgv, "label");
      if (label === undefined) {
        throw new CliInputError("Missing required option --label.");
      }
      const allowedOrigins = readStringListOption(parsedArgv, "allowed-origin");

      return await (dependencies.createProjectTokenCommand ?? defaultCreateProjectTokenCommand)(
        appendCommonAuthOptions(parsedArgv, {
          projectId: requirePositional(parsedArgv, 3, "project-id"),
          label,
          ...(allowedOrigins === undefined ? {} : { allowedOrigins })
        })
      );
    }

    if (action === "revoke") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json"]);
      ensureNoExtraPositionals(parsedArgv, 5);

      return await (dependencies.revokeProjectTokenCommand ?? defaultRevokeProjectTokenCommand)(
        appendCommonAuthOptions(parsedArgv, {
          projectId: requirePositional(parsedArgv, 3, "project-id"),
          tokenId: requirePositional(parsedArgv, 4, "token-id")
        })
      );
    }
  }

  if (scope === "member") {
    if (action === "list") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "limit", "include-scope"]);
      ensureNoExtraPositionals(parsedArgv, 3);

      const input = appendCommonAuthOptions(
        parsedArgv,
        {} as {
          limit?: number;
          includeScope?: boolean;
          authFilePath?: string;
          json?: boolean;
        }
      );
      const limit = readLimitOption(parsedArgv);
      if (limit !== undefined) {
        input.limit = limit;
      }

      const includeScope = readBooleanOption(parsedArgv, "include-scope");
      if (includeScope !== undefined) input.includeScope = includeScope;
      return await (dependencies.listMemberTokensCommand ?? defaultListMemberTokensCommand)(input);
    }

    if (action === "create") {
      expectNoUnknownOptions(parsedArgv, [
        "auth-file",
        "json",
        "label",
        "scope-json",
        "expires-at"
      ]);
      ensureNoExtraPositionals(parsedArgv, 3);

      const label = readStringOption(parsedArgv, "label");
      if (label === undefined) {
        throw new CliInputError("Missing required option --label.");
      }

      const scopeJson = readStringOption(parsedArgv, "scope-json");
      let declaration;
      if (scopeJson !== undefined) {
        try {
          declaration = MemberTokenScopeDeclarationSchema.parse(JSON.parse(scopeJson));
        } catch {
          throw new CliInputError("Invalid --scope-json declaration.");
        }
      }
      const expiresAt = readStringOption(parsedArgv, "expires-at");
      return await (dependencies.createMemberTokenCommand ?? defaultCreateMemberTokenCommand)(
        appendCommonAuthOptions(parsedArgv, {
          label,
          ...(declaration === undefined ? {} : { scope: declaration }),
          ...(expiresAt === undefined ? {} : { expiresAt })
        })
      );
    }

    if (action === "revoke") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json"]);
      ensureNoExtraPositionals(parsedArgv, 4);

      return await (dependencies.revokeMemberTokenCommand ?? defaultRevokeMemberTokenCommand)(
        appendCommonAuthOptions(parsedArgv, {
          tokenId: requirePositional(parsedArgv, 3, "token-id")
        })
      );
    }
  }

  throw new CliInputError("Unknown token command.");
}
