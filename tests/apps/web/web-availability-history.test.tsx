// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { expect, it } from "vitest";
import { AvailabilityHistory } from "../../../apps/web/src/components/system/availability-history.js";
import type { AvailabilityCheckDailyRollupRecord } from "../../../apps/web/src/lib/api.js";

it("shows eight days and expands only the selected check's older history", async () => {
  const rollups: AvailabilityCheckDailyRollupRecord[] = Array.from({ length: 30 }, (_, index) => ({
    day: new Date(Date.UTC(2026, 10, 30 - index)).toISOString().slice(0, 10),
    state: "operational",
    project_id: "project-a",
    check_id: "check-a",
    total_checks: index + 1,
    successful_checks: index + 1,
    failed_checks: 0,
    degraded_checks: 0,
    first_checked_at: null,
    last_checked_at: null,
    incident_ids: [],
    avg_duration_ms: 20,
    downtime_seconds: 0
  }));
  const user = userEvent.setup();
  const { rerender } = render(
    <AvailabilityHistory key="first" rollups={rollups} failureThreshold={2} />
  );
  const eighthDay = screen.getByText(/^8 checks/);
  expect(screen.queryByText(/^9 checks/)).toBeNull();
  const showMore = screen.getByRole("button", { name: "Show 22 more days" });
  expect(showMore.parentElement).toHaveClass("justify-center");
  expect(showMore.querySelector(".lucide-chevron-down")).toBeInTheDocument();
  expect(
    eighthDay.compareDocumentPosition(showMore) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();

  await user.click(showMore);
  const lastDay = screen.getByText(/^30 checks/);
  const showFewer = screen.getByRole("button", { name: "Show fewer" });
  expect(showFewer.querySelector(".lucide-chevron-up")).toBeInTheDocument();
  expect(
    lastDay.compareDocumentPosition(showFewer) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  await user.click(showFewer);
  expect(screen.queryByText(/^9 checks/)).toBeNull();
  await user.click(screen.getByRole("button", { name: "Show 22 more days" }));
  rerender(<AvailabilityHistory key="second" rollups={rollups.slice(0, 9)} failureThreshold={2} />);
  expect(screen.getByRole("button", { name: "Show 1 more day" })).toHaveAttribute(
    "aria-expanded",
    "false"
  );
  expect(screen.queryByText(/^9 checks/)).toBeNull();
});
