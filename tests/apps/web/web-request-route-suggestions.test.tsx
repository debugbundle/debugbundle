// @vitest-environment jsdom

import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { MemoryRouter } from "../../../node_modules/.pnpm/node_modules/react-router-dom/dist/index.js";
import { afterEach, expect, it, vi } from "vitest";
import { RequestRouteSuggestionsCard } from "../../../apps/web/src/components/system/request-route-suggestions-card.js";

afterEach(() => vi.unstubAllGlobals());

const checkout = {
  route: "/checkout",
  method: "GET",
  service: "api",
  environment: "production",
  deployed_at: "2026-11-27T11:00:00.000Z",
  prior_success_at: "2026-11-27T10:55:00.000Z",
  first_404_at: "2026-11-27T11:04:00.000Z",
  last_404_at: "2026-11-27T11:09:00.000Z",
  retained_404_count: 3,
  already_promoted: true,
  policy_scope: "project"
};

it("loads qualified 404 evidence only on expansion and recovers from a read failure", async () => {
  const fetchEvidence = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ error: "temporary" }), { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        coverage: "all_requests",
        suggestions: [checkout]
      })
    );
  vi.stubGlobal("fetch", fetchEvidence);
  const user = userEvent.setup();
  render(<RequestRouteSuggestionsCard projectId="project-one" />);
  expect(fetchEvidence).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Post-deploy 404 suggestions" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Route suggestions could not be loaded."
  );
  await user.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("GET /checkout")).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "Post-deploy 404 suggestions" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Review capture policy" })).toBeNull();
  expect(screen.getByText(/applies across the project/)).toBeInTheDocument();
  expect(fetchEvidence).toHaveBeenCalledTimes(2);
  expect(fetchEvidence).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/v1\/projects\/project-one\/capture-policy\/404-suggestions$/),
    { credentials: "include", signal: expect.any(AbortSignal) }
  );
});

it("pages a full result locally and reveals the precise evidence for the selected route", async () => {
  const suggestions = Array.from({ length: 20 }, (_, index) => ({
    ...checkout,
    route: `/checkout/step-${index + 1}`,
    already_promoted: index === 10
  }));
  const read = vi.fn().mockResolvedValue(Response.json({ coverage: "all_requests", suggestions }));
  vi.stubGlobal("fetch", read);
  const user = userEvent.setup();
  const policyPath = "/projects/example/settings#capture-policy";
  render(
    <MemoryRouter>
      <RequestRouteSuggestionsCard projectId="project-one" capturePolicyPath={policyPath} />
    </MemoryRouter>
  );
  await user.click(screen.getByRole("button", { name: "Post-deploy 404 suggestions" }));
  const table = await screen.findByRole("table");
  expect(within(table).getAllByRole("row")).toHaveLength(11);
  expect(screen.queryByText("GET /checkout/step-11")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Go to next page" }));
  expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Go to next page" })).toBeDisabled();
  const toggle = within(table).getByRole("button", {
    name: /GET \/checkout\/step-11 .*api.*production/
  });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  toggle.focus();
  await user.keyboard("{Enter}");
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  const evidence = document.getElementById(toggle.getAttribute("aria-controls")!)!;
  expect(within(evidence).getByText("Prior success")).toBeVisible();
  expect(within(evidence).getByText("Matching deploy")).toBeVisible();
  expect(Array.from(evidence.querySelectorAll("time"), (time) => time.dateTime)).toEqual([
    checkout.prior_success_at,
    checkout.deployed_at,
    checkout.first_404_at,
    checkout.last_404_at
  ]);
  const last404 = within(evidence).getByTitle(checkout.last_404_at);
  expect(last404).toHaveTextContent("2026");
  expect(last404).toHaveTextContent(/11:09:00/);
  expect(within(table).getByText("Covered by capture policy")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Review capture policy" })).toHaveAttribute(
    "href",
    policyPath
  );
  await user.keyboard(" ");
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await user.click(screen.getByRole("button", { name: "Go to previous page" }));
  expect(screen.queryByText("GET /checkout/step-11")).toBeNull();
  expect(read).toHaveBeenCalledTimes(1);
});

it.each([
  ["limited", "The current capture policy provides limited request evidence."],
  ["all_requests", "No routes met the evidence threshold."]
])("explains empty evidence for %s coverage", async (coverage, message) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ coverage, suggestions: [] })));
  const user = userEvent.setup();
  render(<RequestRouteSuggestionsCard projectId="project-one" />);
  await user.click(screen.getByRole("button", { name: "Post-deploy 404 suggestions" }));
  expect(await screen.findByText(message)).toBeInTheDocument();
});
