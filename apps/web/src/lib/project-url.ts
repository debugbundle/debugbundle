const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const projectSuffix = /-([0-9a-z]{12})-([0-9a-z]{13})$/;
const maxUuid = (1n << 128n) - 1n;

export function projectPath(project: { project_id: string; name: string }): string {
  const id = project.project_id;
  if (!uuidPattern.test(id)) return `/projects/${encodeURIComponent(id)}`;

  const name =
    project.name
      .normalize("NFKD")
      .replace(/\p{Mark}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60)
      .replace(/-$/, "") || "project";
  const encoded = BigInt(`0x${id.replaceAll("-", "")}`)
    .toString(36)
    .padStart(25, "0");
  return `/projects/${name}-${encoded.slice(0, 12)}-${encoded.slice(12)}`;
}

/** The descriptive prefix may change. The suffix always resolves to the original UUID. */
export function decodeProjectRouteKey(key: string): string {
  const match = projectSuffix.exec(key);
  if (match === null) return uuidPattern.test(key) ? key.toLowerCase() : key;
  let value = 0n;
  for (const character of `${match[1]}${match[2]}`) {
    value = value * 36n + BigInt(Number.parseInt(character, 36));
  }
  if (value > maxUuid) return key;
  const hex = value.toString(16).padStart(32, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
