// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearWebFlowAttribution,
  initializeWebFlows,
  observeWebFlowAuthentication,
  observeWebActivationStep,
  readWebFlowAttribution,
  setWebFlowCaptureAllowed
} from "../../../apps/web/src/lib/dogfooding-flows.js";

const clients = [0, 1].map(() => ({
  setConsent: vi.fn(),
  start: vi.fn().mockResolvedValue(true),
  step: vi.fn().mockResolvedValue(true),
  arrive: vi.fn().mockResolvedValue(true),
  handoff: vi.fn(),
  withdraw: vi.fn()
}));
const createClient = (options: { flowKey: string }) =>
  clients[options.flowKey === "site-acquisition" ? 0 : 1]!;
const env = {
  VITE_API_URL: "https://api.example.test",
  VITE_DEBUGBUNDLE_FLOW_PROJECT_ID: "00000000-0000-4000-8000-000000000001",
  VITE_DEBUGBUNDLE_FLOW_PROJECT_TOKEN: "dbundle_proj_test"
};

describe("hosted app flow integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    Object.defineProperty(document, "referrer", { configurable: true, value: "" });
    clearWebFlowAttribution();
    initializeWebFlows({}, false);
    clients[0]!.arrive.mockResolvedValue(true);
  });

  it("keeps capture inactive without a configured project or allowed policy", async () => {
    initializeWebFlows(env, false, createClient);
    await observeWebFlowAuthentication(true);
    await observeWebActivationStep("project_created");
    expect(clients[0]!.arrive).not.toHaveBeenCalled();
    expect(clients[1]!.start).not.toHaveBeenCalled();
  });

  it("records authentication only after app arrival and a confirmed session", async () => {
    let arrived: (value: boolean) => void = () => {};
    clients[0]!.arrive.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        arrived = resolve;
      })
    );
    initializeWebFlows(env, true, createClient);
    await observeWebFlowAuthentication(false);
    const complete = observeWebFlowAuthentication(true);
    expect(clients[0]!.step).not.toHaveBeenCalled();
    arrived(true);
    await complete;
    expect(clients[0]!.step).toHaveBeenCalledWith("signed_in");
    expect(clients[0]!.start).not.toHaveBeenCalled();
  });

  it("records an explicitly unlinked app arrival with safe acquisition attribution when the handoff is missing", async () => {
    window.history.replaceState({}, "", "/signup?utm_source=chatgpt.com&utm_campaign=launch");
    clients[0]!.arrive.mockResolvedValueOnce(false);
    initializeWebFlows(env, true, createClient);
    await observeWebFlowAuthentication(true);
    expect(clients[0]!.start).toHaveBeenCalledWith("app_opened", {
      source: "chatgpt.com",
      campaign: "launch"
    });
    expect(clients[0]!.step).toHaveBeenCalledWith("signed_in");

    // Subsequent activation in the same tab inherits the landing attribution even after navigation.
    window.history.replaceState({}, "", "/dashboard");
    await observeWebActivationStep("project_created");
    expect(clients[1]!.start).toHaveBeenCalledWith("project_created", {
      source: "chatgpt.com",
      campaign: "launch"
    });
  });

  it("starts activation with external referrer or direct fallback and records later observations", async () => {
    Object.defineProperty(document, "referrer", {
      configurable: true,
      value: "https://github.com/debugbundle/debugbundle"
    });
    initializeWebFlows(env, true, createClient);
    await observeWebActivationStep("project_created");
    await observeWebActivationStep("incident_opened");
    await observeWebActivationStep("bundle_retrieved");
    expect(clients[1]!.start).toHaveBeenCalledWith("project_created", { source: "github.com" });
    expect(clients[1]!.step.mock.calls).toEqual([["incident_opened"], ["bundle_retrieved"]]);

    clearWebFlowAttribution();
    Object.defineProperty(document, "referrer", { configurable: true, value: "" });
    expect(readWebFlowAttribution()).toEqual({ source: "direct" });

    // Credential-like or card-like UTM parameters are dropped before storing or sending.
    window.history.replaceState(
      {},
      "",
      `/signup?utm_source=dbundle_proj_${"a".repeat(32)}&utm_campaign=4242424242424242`
    );
    expect(readWebFlowAttribution()).toEqual({ source: "direct" });
  });

  it("withdraws both clients, clears stored attribution, and stops subsequent observations", async () => {
    window.history.replaceState({}, "", "/signup?utm_source=github.com");
    initializeWebFlows(env, true, createClient);
    setWebFlowCaptureAllowed(false);
    window.history.replaceState({}, "", "/");
    expect(readWebFlowAttribution()).toEqual({ source: "direct" });
    await observeWebFlowAuthentication(true);
    await observeWebActivationStep("project_created");
    expect(clients.every((client) => client.setConsent.mock.lastCall?.[0] === false)).toBe(true);
    expect(clients[0]!.step).not.toHaveBeenCalled();
    expect(clients[1]!.start).not.toHaveBeenCalled();
  });
});
