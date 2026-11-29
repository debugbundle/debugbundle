import { listIncidents, type IncidentRecord } from "./api.js";
import { isIncidentAttentionToday, type LocalDayWindow } from "./incidents-today.js";

const DASHBOARD_INCIDENTS_TODAY_PAGE_SIZE = 10;
const DASHBOARD_INCIDENTS_TODAY_SCAN_LIMIT = 100;

export type DashboardIncidentsTodayCursor = {
  sourceCursor: string | null;
  matchOffset: number;
};

export async function loadDashboardAttentionIncidentPage(
  todayWindow: LocalDayWindow,
  cursor: string | null,
  pageSize = DASHBOARD_INCIDENTS_TODAY_PAGE_SIZE,
  projectId?: string
): Promise<{
  items: IncidentRecord[];
  nextCursor: string | null;
  totalPages?: number | undefined;
  totalCount?: number | undefined;
}> {
  let scannedMatches = 0;
  let remainingSourceCursor: string | null = null;
  const items: IncidentRecord[] = [];
  let currentCursor = decodeDashboardIncidentsTodayCursor(cursor);

  while (items.length < pageSize) {
    const response = await listDashboardAttentionIncidentMatches(
      todayWindow,
      currentCursor.sourceCursor,
      projectId
    );
    scannedMatches += response.matchedIncidents.length;
    remainingSourceCursor =
      response.reachedOlderIncidents || response.nextSourceCursor === currentCursor.sourceCursor
        ? null
        : response.nextSourceCursor;
    const availableIncidents = response.matchedIncidents.slice(currentCursor.matchOffset);
    const remainingPageSize = pageSize - items.length;
    const incidentsToTake = availableIncidents.slice(0, remainingPageSize);

    items.push(...incidentsToTake);

    const nextMatchOffset = currentCursor.matchOffset + incidentsToTake.length;
    if (nextMatchOffset < response.matchedIncidents.length) {
      return finishPage({
        sourceCursor: currentCursor.sourceCursor,
        matchOffset: nextMatchOffset
      });
    }

    if (
      response.nextSourceCursor === null ||
      response.nextSourceCursor === currentCursor.sourceCursor ||
      response.reachedOlderIncidents
    ) {
      return finishPage(null);
    }

    currentCursor = {
      sourceCursor: response.nextSourceCursor,
      matchOffset: 0
    };
  }

  return finishPage(currentCursor);

  async function finishPage(continuation: DashboardIncidentsTodayCursor | null): Promise<{
    items: IncidentRecord[];
    nextCursor: string | null;
    totalPages?: number;
    totalCount?: number;
  }> {
    // The same offset can point to different incidents after an insertion or
    // local-day rollover. Make that boundary visible to cursor refresh.
    const nextCursor =
      continuation === null
        ? null
        : JSON.stringify({
            ...continuation,
            boundary: items.at(-1)?.incident_id,
            localDay: todayWindow.startsAtIso
          });
    if (cursor !== null) return { items, nextCursor };
    // Continue counting after the source pages already read for this display page.
    const remainingMatches =
      remainingSourceCursor === null
        ? 0
        : await countDashboardAttentionIncidents(todayWindow, remainingSourceCursor, projectId);
    return {
      items,
      nextCursor,
      totalPages: Math.max(1, Math.ceil((scannedMatches + remainingMatches) / pageSize)),
      totalCount: scannedMatches + remainingMatches
    };
  }
}

async function countDashboardAttentionIncidents(
  todayWindow: LocalDayWindow,
  sourceCursor: string | null,
  projectId?: string
): Promise<number> {
  let total = 0;

  while (true) {
    const response = await listDashboardAttentionIncidentMatches(
      todayWindow,
      sourceCursor,
      projectId
    );
    total += response.matchedIncidents.length;

    if (
      response.nextSourceCursor === null ||
      response.nextSourceCursor === sourceCursor ||
      response.reachedOlderIncidents
    ) {
      return total;
    }

    sourceCursor = response.nextSourceCursor;
  }
}

function decodeDashboardIncidentsTodayCursor(value: string | null): DashboardIncidentsTodayCursor {
  if (value === null) {
    return {
      sourceCursor: null,
      matchOffset: 0
    };
  }

  try {
    const parsed = JSON.parse(value) as Partial<DashboardIncidentsTodayCursor>;
    const sourceCursor = typeof parsed.sourceCursor === "string" ? parsed.sourceCursor : null;
    const parsedMatchOffset = parsed.matchOffset;
    const matchOffset =
      Number.isInteger(parsedMatchOffset) &&
      parsedMatchOffset !== undefined &&
      parsedMatchOffset >= 0
        ? parsedMatchOffset
        : 0;

    return {
      sourceCursor,
      matchOffset
    };
  } catch {
    return {
      sourceCursor: value,
      matchOffset: 0
    };
  }
}

async function listDashboardAttentionIncidentMatches(
  todayWindow: LocalDayWindow,
  sourceCursor: string | null,
  projectId?: string
): Promise<{
  matchedIncidents: IncidentRecord[];
  nextSourceCursor: string | null;
  reachedOlderIncidents: boolean;
}> {
  const response = await listIncidents({
    limit: DASHBOARD_INCIDENTS_TODAY_SCAN_LIMIT,
    ...(projectId ? { projectId } : {}),
    ...(sourceCursor === null ? {} : { cursor: sourceCursor })
  });
  const matchedIncidents = response.incidents.filter((incident) =>
    isIncidentAttentionToday(incident, todayWindow)
  );
  const oldestScannedIncident = response.incidents.at(-1);
  const reachedOlderIncidents =
    oldestScannedIncident !== undefined &&
    isIncidentLastSeenBeforeWindow(oldestScannedIncident, todayWindow);

  return {
    matchedIncidents,
    nextSourceCursor: response.nextCursor,
    reachedOlderIncidents
  };
}

function isIncidentLastSeenBeforeWindow(
  incident: IncidentRecord,
  todayWindow: LocalDayWindow
): boolean {
  const lastSeenAt = new Date(incident.last_seen_at).getTime();
  return Number.isFinite(lastSeenAt) && lastSeenAt < todayWindow.startsAtMs;
}
