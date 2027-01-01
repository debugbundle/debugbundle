import type { CustomHostedExtendedOperations } from "../../../packages/mcp-core/src/index.js";

import type { CustomMcpOperationsDeps } from "./custom-mcp-ops-context.js";
import { createCustomMcpReadOperations } from "./custom-mcp-read-operations.js";
import { createCustomMcpInsightReadOperations } from "./custom-mcp-read-insights.js";
import { createCustomMcpIncidentWriteOperations } from "./custom-mcp-write-incidents.js";
import { createCustomMcpMonitoringWriteOperations } from "./custom-mcp-write-monitoring.js";
import { createCustomMcpAnalyticsWriteOperations } from "./custom-mcp-write-analytics.js";
import { createCustomMcpAutomationWriteOperations } from "./custom-mcp-write-automation.js";
import { createCustomMcpReportWriteOperations } from "./custom-mcp-write-reports.js";

export function createCustomMcpExtendedOperations(
  deps: CustomMcpOperationsDeps
): CustomHostedExtendedOperations {
  return {
    ...createCustomMcpReadOperations(deps),
    ...createCustomMcpInsightReadOperations(deps),
    ...createCustomMcpIncidentWriteOperations(deps),
    ...createCustomMcpMonitoringWriteOperations(deps),
    ...createCustomMcpAnalyticsWriteOperations(deps),
    ...createCustomMcpAutomationWriteOperations(deps),
    ...createCustomMcpReportWriteOperations(deps)
  };
}
