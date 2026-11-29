import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { fenceObjectNamespaceWrites } from "../../../packages/storage/src/object-namespace-writer.js";

describe("object namespace write ownership", () => {
  it("leases avatar writes against the user and reuses an unexpired permit", async () => {
    const id = randomUUID();
    const query = vi.fn().mockResolvedValue({ rows: [{ granted: true }] });
    const putObject = vi.fn().mockResolvedValue(undefined);
    const writer = fenceObjectNamespaceWrites({ query }, { putObject });
    const request = {
      key: `avatars/users/${id}/image.png`,
      body: Buffer.from("image"),
      contentType: "image/png"
    };
    await writer.putObject(request);
    await writer.putObject(request);
    expect(query).toHaveBeenCalledOnce();
    expect(query).toHaveBeenCalledWith(expect.stringContaining("SELECT id FROM users"), [
      "avatar",
      id,
      120
    ]);
    expect(putObject).toHaveBeenCalledTimes(2);
    expect(putObject).toHaveBeenLastCalledWith({ ...request, timeoutMs: 30_000 });
  });

  it("rejects a new avatar writer after the user loses ownership", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ granted: false }] });
    const putObject = vi.fn();
    const writer = fenceObjectNamespaceWrites({ query }, { putObject });
    await expect(
      writer.putObject({
        key: `avatars/users/${randomUUID()}/image.png`,
        body: Buffer.from("image"),
        contentType: "image/png"
      })
    ).rejects.toThrow("object_namespace_deleted");
    expect(putObject).not.toHaveBeenCalled();
  });

  it("preserves independently authorised object families without creating a namespace lease", async () => {
    const query = vi.fn();
    const putObject = vi.fn().mockResolvedValue(undefined);
    const writer = fenceObjectNamespaceWrites({ query }, { putObject });
    const request = {
      key: "independent/report.json",
      body: Buffer.from("{}"),
      contentType: "application/json",
      timeoutMs: 500
    };
    await writer.putObject(request);
    expect(query).not.toHaveBeenCalled();
    expect(putObject).toHaveBeenCalledWith(request);
  });
});
