export const CUSTOM_PROJECT_ENVIRONMENT_VALUE = "__custom__";

export const PROJECT_ENVIRONMENT_OPTIONS = [
  { value: "production", label: "Production" },
  { value: "staging", label: "Staging" },
  { value: "development", label: "Development" },
  { value: CUSTOM_PROJECT_ENVIRONMENT_VALUE, label: "Custom" }
] as const;

export function formatProjectEnvironmentLabel(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const preset = PROJECT_ENVIRONMENT_OPTIONS.find(
    (option) =>
      option.value !== CUSTOM_PROJECT_ENVIRONMENT_VALUE && option.value === trimmed.toLowerCase()
  );
  if (preset) {
    return preset.label;
  }
  if (trimmed === trimmed.toLowerCase() && /^[a-z][a-z0-9_-]*$/.test(trimmed)) {
    return `${trimmed[0]!.toUpperCase()}${trimmed.slice(1)}`;
  }
  return trimmed;
}

export function slugifyProjectName(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return normalized.length > 0 ? normalized : "";
}