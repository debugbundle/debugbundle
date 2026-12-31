import { expect, it, vi } from "vitest";
import { runCli } from "../../../apps/cli/src/main.js";
import { referralsWithAuthCommand } from "../../../apps/cli/src/referral-commands.js";
import { REFERRAL_TERMS_VERSION } from "../../../packages/referrals/src/referral-contracts.js";

it("requires explicit terms acceptance and explicit attribution correction", async () => {
  const command = vi.fn().mockResolvedValue({ exitCode: 0, output: "ok" });
  expect((await runCli(["referrals", "join"], { referralsCommand: command })).exitCode).not.toBe(0);
  expect(command).not.toHaveBeenCalled();
  await runCli(["referrals", "join", "--accept-terms-version", REFERRAL_TERMS_VERSION, "--json"], {
    referralsCommand: command
  });
  expect(command).toHaveBeenLastCalledWith({
    action: "join",
    termsVersion: REFERRAL_TERMS_VERSION,
    json: true
  });
  await runCli(["referrals", "apply", "--code", "ABCD234567", "--confirm-change"], {
    referralsCommand: command
  });
  expect(command).toHaveBeenLastCalledWith({
    action: "apply",
    code: "ABCD234567",
    explicitCorrection: true,
    json: false
  });
});
it("rejects unknown options and extra identities before transport", async () => {
  const command = vi.fn();
  for (const args of [
    ["clients", "--limit", "101"],
    ["apply", "--code", "bad"],
    ["status", "--user-id", "other"]
  ]) {
    expect((await runCli(["referrals", ...args], { referralsCommand: command })).exitCode).not.toBe(
      0
    );
  }
  expect(command).not.toHaveBeenCalled();
});
it("uses the authenticated actor and preserves a policy refusal without exposing the credential", async () => {
  const request = vi.fn().mockResolvedValue({ status: 409, body: { error: "attribution_frozen" } });
  const result = await referralsWithAuthCommand(
    { action: "apply", code: "ABCD234567" },
    {
      readAuthState: vi.fn().mockResolvedValue({
        base_url: "https://api.debugbundle.com",
        bearer_token: "private-token"
      }),
      createHttpClient: () => ({ request })
    }
  );
  expect(result.exitCode).toBe(5);
  expect(result.output).toBe("attribution_frozen");
  expect(request).toHaveBeenCalledWith({
    bearerToken: "private-token",
    method: "POST",
    path: "/v1/referrals/attribution",
    body: { code: "ABCD234567", explicit_correction: false }
  });
});
it("requires a stable payout claim ID and explicit confirmation before recording an external payment", async () => {
  const command = vi.fn().mockResolvedValue({ exitCode: 0, output: "ok" }),
    id = "11111111-1111-4111-8111-111111111111";
  expect(
    (await runCli(["referrals", "claim-payout", "--partner", id], { referralsCommand: command }))
      .exitCode
  ).not.toBe(0);
  expect(
    (
      await runCli(["referrals", "payout-record", "--batch", id, "--reference", "bank-001"], {
        referralsCommand: command
      })
    ).exitCode
  ).not.toBe(0);
  expect(command).not.toHaveBeenCalled();
  await runCli(["referrals", "claim-payout", "--partner", id, "--claim", id], {
    referralsCommand: command
  });
  expect(command).toHaveBeenLastCalledWith({
    action: "claim-payout",
    partnerId: id,
    claimId: id,
    json: false
  });
  await runCli(
    [
      "referrals",
      "payout-record",
      "--batch",
      id,
      "--reference",
      "bank-001",
      "--confirm-external-payment"
    ],
    { referralsCommand: command }
  );
  expect(command).toHaveBeenLastCalledWith({
    action: "payout-record",
    batchId: id,
    externalReference: "bank-001",
    confirmedExternalPayment: true,
    json: false
  });
});

import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

it("uploads, removes and downloads payout receipts with 0600 local permissions via CLI", async () => {
  const dir = await mkdtemp(join(tmpdir(), "db-payout-cli-"));
  const batchId = "11111111-1111-4111-8111-111111111111";
  const evidenceId = "22222222-2222-4222-8222-222222222222";
  const pdf = Buffer.from("%PDF-1.7\ncli-receipt");
  try {
    const srcPath = join(dir, "receipt.pdf");
    const outPath = join(dir, "downloaded.pdf");
    await writeFile(srcPath, pdf);
    const evidence = {
      evidence_id: evidenceId,
      batch_id: batchId,
      filename: "receipt.pdf",
      content_type: "application/pdf",
      byte_size: pdf.length,
      sha256: "a".repeat(64),
      uploaded_at: "2026-12-31T10:00:00.000Z"
    };
    const auth = {
      readAuthState: vi.fn().mockResolvedValue({
        base_url: "https://api.debugbundle.test",
        bearer_token: "cli-token"
      })
    };

    const uploadFetch = vi.fn().mockResolvedValue(Response.json({ evidence }));
    const uploaded = await referralsWithAuthCommand(
      { action: "payout-evidence-upload", batchId, filePath: srcPath, json: true },
      { ...auth, fetchImpl: uploadFetch }
    );
    expect(uploaded.exitCode).toBe(0);
    expect(JSON.parse(uploaded.output)).toEqual({ evidence });
    expect(uploadFetch).toHaveBeenCalledWith(
      `https://api.debugbundle.test/v2/referrals/payouts/${batchId}/evidence?filename=receipt.pdf`,
      expect.objectContaining({ method: "POST" })
    );

    const downloadFetch = vi.fn().mockResolvedValue(
      new Response(pdf, {
        status: 200,
        headers: { "content-type": "application/pdf" }
      })
    );
    const downloaded = await referralsWithAuthCommand(
      { action: "payout-evidence-download", batchId, evidenceId, outputPath: outPath, json: true },
      { ...auth, fetchImpl: downloadFetch }
    );
    expect(downloaded.exitCode).toBe(0);
    expect(await readFile(outPath)).toEqual(pdf);
    expect((await stat(outPath)).mode & 0o777).toBe(0o600);

    const removeFetch = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    const removed = await referralsWithAuthCommand(
      { action: "payout-evidence-remove", batchId, evidenceId, json: true },
      { ...auth, fetchImpl: removeFetch }
    );
    expect(removed.exitCode).toBe(0);
    expect(JSON.parse(removed.output)).toEqual({ ok: true });

    // CLI argument parsing for new subcommands
    const command = vi.fn().mockResolvedValue({ exitCode: 0, output: "ok" });
    await runCli(
      ["referrals", "payout-evidence-upload", "--batch", batchId, "--file", srcPath, "--json"],
      { referralsCommand: command }
    );
    expect(command).toHaveBeenLastCalledWith({
      action: "payout-evidence-upload",
      batchId,
      filePath: srcPath,
      json: true
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
