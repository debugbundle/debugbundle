import { it, expect } from "vitest";
import { createDevMockApi } from "../../scripts/dev-mock/api.js";
import {
  SecurityOverviewSchema,
  SecurityPreviewSchema,
  SecurityFindingSchema,
  SecuritySummarySchema
} from "../../packages/shared-types/src/security-events.js";

const path = "/v1/projects/00000000-0000-4000-8000-000000000003/security";
const empty = path.replace("0003/", "0002/");

it("opens Fulfilment API investigations and supports aligned lifecycle triage local to each project", () => {
  const { handle } = createDevMockApi();
  const read = (op: string, fields = {}) => handle("POST", path, { op, ...fields });
  const list = (status = "all") => SecurityOverviewSchema.parse(read("list", { status }).body);

  expect(SecuritySummarySchema.parse(read("summary").body)).toEqual({
    open_count: 2,
    high_or_critical_open_count: 2,
    total_count: 3
  });
  expect(SecuritySummarySchema.parse(handle("POST", empty, { op: "summary" }).body)).toEqual({
    open_count: 0,
    high_or_critical_open_count: 0,
    total_count: 0
  });

  const data = list("all");
  expect(data.findings.length).toBeGreaterThanOrEqual(3);
  expect(data.total_count).toBe(3);

  for (const { id } of data.findings) {
    const detail = SecurityFindingSchema.parse(read("detail", { id }).body);
    expect(detail.investigation?.first_matches?.length).toBeGreaterThan(0);
    expect(handle("POST", empty, { op: "detail", id }).status).toBe(404);
  }

  const id = data.findings[0]!.id;
  expect(read("resolve", { id }).status).toBe(200);
  expect(SecuritySummarySchema.parse(read("summary").body).open_count).toBe(1);

  expect(read("reopen", { id }).status).toBe(200);
  expect(SecuritySummarySchema.parse(read("summary").body).open_count).toBe(2);

  const future = new Date(Date.now() + 86_400_000).toISOString();
  expect(read("snooze", { id, snoozed_until: future }).status).toBe(200);
  expect(list("snoozed").findings.some((f) => f.id === id)).toBe(true);

  expect(read("expect", { id }).status).toBe(200);
  expect(list("expected").findings.some((f) => f.id === id)).toBe(true);

  expect(createDevMockApi().handle("POST", path, { op: "summary" }).body).toMatchObject({
    open_count: 2
  });

  const source = data.sources.find((s) => s.automatic)!;
  expect(read("rotate", { id: source.id }).status).toBe(409);
  expect(read("configure", { id: source.id, enabled: false }).status).toBe(200);
  expect(list("all").sources.find((s) => s.id === source.id)).toMatchObject({
    enabled: false
  });
  expect(read("sources").body).toEqual({ sources: list("all").sources });
  expect(read("configure", { id: source.id }).status).toBe(400);
});

it("simulates stateless route preview, single-use credentials, and revocation", () => {
  const { handle } = createDevMockApi();
  const send = (op: string, fields = {}) => handle("POST", empty, { op, ...fields });
  const list = () => SecurityOverviewSchema.parse(send("list").body);
  const labels = { service: "checkout", environment: "production" };
  const scope = { ...labels, method: "POST", status: 429, path: "/wp-login.php" };
  const preview = SecurityPreviewSchema.parse(send("preview", { scope }).body);
  expect(preview.state).toBe("immediate");

  const { secret, id } = send("create", labels).body as { secret: string; id: string };
  expect(secret).toBeTruthy();
  expect(send("create", labels).status).toBe(409);
  expect(send("rotate", { id }).body).toMatchObject({ id, secret: expect.any(String) });
  expect(JSON.stringify(send("list").body)).not.toContain(secret);
  expect(send("revoke", { id }).status).toBe(200);
  expect(list().sources[0]).toMatchObject({
    revoked: true,
    enabled: false
  });
  expect(send("configure", { id, enabled: true }).status).toBe(409);
});
