import {
  AvailabilityMaintenanceActionSchema,
  type AvailabilityMaintenanceAction
} from "../../../packages/shared-types/src/availability-maintenance.js";
import {
  createAvailabilityMaintenanceStore,
  type AvailabilityMaintenanceStore
} from "../../../packages/storage/src/availability-maintenance-store.js";
import {
  createScopedOperatorStore,
  type ScopedOperatorStore
} from "../../../packages/storage/src/scoped-operator-store.js";
import type { Queryable } from "../../../packages/storage/src/types.js";

export interface AvailabilityMaintenanceDependencies {
  store: AvailabilityMaintenanceStore;
  operators: ScopedOperatorStore<AvailabilityMaintenanceAction>;
}

export function createAvailabilityMaintenanceDependencies(
  db: Queryable,
  emails: readonly string[]
): AvailabilityMaintenanceDependencies {
  const allowed = new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean));
  return {
    store: createAvailabilityMaintenanceStore(db),
    operators: createScopedOperatorStore(db, {
      table: "availability_maintenance_operator_delegations",
      actions: AvailabilityMaintenanceActionSchema,
      maxActions: 2,
      isAllowed: (email) => allowed.has(email.trim().toLowerCase()),
      unauthorized: () => new Error("availability_maintenance_operator_authorization_required")
    })
  };
}
