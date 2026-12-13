import { z } from "zod";
import { decodeProjectRouteKey } from "./project-url.js";

const key = "debugbundle.auth.security_finding";
const ids = z.object({ project: z.string().guid(), finding: z.string().guid() });
const storedReturn = ids.extend({ expires: z.number() });

// Rebuild an internal URL from the two IDs. Never propagate arbitrary path
// suffixes, query parameters, project names or fragments through authentication.
function parseFinding(path: string): z.infer<typeof ids> | null {
  const direct = /^\/projects\/([a-z0-9-]+)\/security\/([0-9a-f-]+)\/?(?:\?[^#]*)?$/i.exec(path);
  if (direct) {
    const result = ids.safeParse({
      project: decodeProjectRouteKey(direct[1]!),
      finding: direct[2]!
    });
    return result.success ? result.data : null;
  }
  const legacy = /^\/projects\/([a-z0-9-]+)\/(security|alerts)\/?\?([^#]*)$/i.exec(path);
  if (!legacy) return null;
  const param = legacy[2]?.toLowerCase() === "alerts" ? "security" : "finding";
  const result = ids.safeParse({
    project: decodeProjectRouteKey(legacy[1]!),
    finding: new URLSearchParams(legacy[3]).get(param)
  });
  return result.success ? result.data : null;
}

function findingPath({ project, finding }: z.infer<typeof ids>): string {
  return "/projects/" + project + "/security/" + finding;
}

export function projectLoginPath(location: { pathname: string; search: string }): string {
  const target = parseFinding(location.pathname + location.search);
  return target
    ? "/login?" + new URLSearchParams({ next: findingPath(target) }).toString()
    : "/login";
}

// OAuth leaves the application. Keep the two opaque IDs in this tab only,
// separate from the provider URL and state. Sign-in still works without storage.
export function setGithubFindingReturn(path: string | null): void {
  try {
    sessionStorage.removeItem(key);
    const target = path ? parseFinding(path) : null;
    if (target)
      sessionStorage.setItem(
        key,
        JSON.stringify({ ...target, expires: Date.now() + 10 * 60 * 1000 })
      );
  } catch {
    return;
  }
}

export function pendingGithubFinding(): string | null {
  try {
    const target = storedReturn.safeParse(JSON.parse(sessionStorage.getItem(key) ?? "null"));
    return target.success && target.data.expires > Date.now() ? findingPath(target.data) : null;
  } catch {
    return null;
  }
}
