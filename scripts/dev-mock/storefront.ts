import { createHash } from "node:crypto";
import { base } from "./base.js";
import type { MockRecord } from "./fixtures.js";

// Stable identifiers keep dashboard links, health events and captured evidence connected.
export const checkoutId = "de1fe088-feff-5eab-8984-78ee55ceae30";
export const shippingId = "6590a8ac-f7f1-5a86-b8c4-48648aa31f2e";
export const resourceId = "e9048bdf-329e-5ecb-bc62-c492f8366c77";

// First and last occurrence are offsets in minutes from the preview clock.
export const storeEvents = [
  {
    id: checkoutId,
    project: 0,
    service: "checkout-api",
    title: "Cannot read properties of null (reading 'currency')",
    severity: "high",
    status: "open",
    count: 18,
    first: 24,
    last: 1,
    method: "POST",
    path: "/checkout",
    httpStatus: 500,
    matchedFields: ["error_type", "route_template", "top_3_frames"]
  },
  {
    id: shippingId,
    project: 2,
    service: "fulfilment-api",
    title: "Health check failed: Shipping quotes returned 503",
    severity: "high",
    status: "open",
    count: 6,
    first: 7,
    last: 2,
    method: "GET",
    path: "/quotes/health",
    httpStatus: 503,
    matchedFields: ["http_status", "request_path"]
  },
  {
    id: "9a6f733f-1160-5cf4-91c1-5022cc8fda50",
    project: 1,
    service: "merchant-api",
    title: "Inventory sync timed out after 5 seconds",
    severity: "medium",
    status: "regressed",
    count: 9,
    first: 34,
    last: 8,
    method: "POST",
    path: "/inventory/sync",
    httpStatus: 504,
    matchedFields: ["error_type", "normalized_message"]
  },
  {
    id: resourceId,
    project: 0,
    service: "storefront-web",
    title: "Image failed to load: checkout-preview.webp",
    severity: "low",
    status: "resolved",
    count: 4,
    first: 71,
    last: 22,
    method: "GET",
    path: "/assets/checkout-preview.webp",
    httpStatus: 403,
    matchedFields: ["resource_url", "error_type"]
  },
  {
    id: "961d862a-7a51-5650-9f40-a5ea4858641f",
    project: 0,
    service: "checkout-api",
    title: "Expired discount code rejected during checkout",
    severity: "medium",
    status: "open",
    count: 7,
    first: 104,
    last: 39,
    method: "POST",
    path: "/cart/discount",
    httpStatus: 422,
    matchedFields: ["http_method", "route_template", "http_status"]
  },
  {
    id: "51311a79-a074-5a4a-853e-4a648065a1cd",
    project: 1,
    service: "export-worker",
    title: "Order export exceeded the file size limit",
    severity: "medium",
    status: "resolved",
    count: 3,
    first: 147,
    last: 81,
    method: "POST",
    path: "/orders/export",
    httpStatus: 413,
    matchedFields: ["error_type", "normalized_message"]
  },
  {
    id: "5704ae0b-f145-543b-a288-237ba79c6db8",
    project: 2,
    service: "carrier-sync",
    title: "Carrier webhook delivery timed out",
    severity: "medium",
    status: "open",
    count: 12,
    first: 190,
    last: 121,
    method: "POST",
    path: "/webhooks/carrier",
    httpStatus: 504,
    matchedFields: ["http_status", "request_path"]
  },
  {
    id: "180a1dc8-2d09-573e-824a-61e4ea55c2de",
    project: 0,
    service: "catalog-api",
    title: "Product search index unavailable",
    severity: "high",
    status: "resolved",
    count: 5,
    first: 251,
    last: 198,
    method: "GET",
    path: "/products/search",
    httpStatus: 503,
    matchedFields: ["http_method", "route_template"]
  },
  {
    id: "33068ab8-78a9-5e04-9502-7a0b7335c590",
    project: 0,
    service: "checkout-api",
    title: "Address lookup returned an empty response",
    severity: "low",
    status: "open",
    count: 8,
    first: 1840,
    last: 1580,
    method: "GET",
    path: "/address/search",
    httpStatus: 502,
    matchedFields: ["http_method", "request_path"]
  },
  {
    id: "16624b1e-9b95-5489-82e4-be414644e353",
    project: 1,
    service: "merchant-api",
    title: "Stock level cache expired during import",
    severity: "low",
    status: "resolved",
    count: 2,
    first: 2990,
    last: 2870,
    method: "POST",
    path: "/inventory/import",
    httpStatus: 409,
    matchedFields: ["error_type", "normalized_message"]
  }
] as const;

const improvements = [
  {
    title: "Missing pricing configuration for shipping country",
    service_name: "checkout-api",
    occurrence_count: 18,
    severity: "high",
    summary: "The checkout service could not find a price for the selected destination."
  },
  {
    title: "Repeated retries while checking stock",
    service_name: "catalog-api",
    occurrence_count: 32,
    severity: "medium",
    summary: "Inventory lookups often need a second attempt before the product page loads."
  },
  {
    title: "Slow response from the shipping provider",
    service_name: "checkout-api",
    occurrence_count: 14,
    severity: "medium",
    summary: "Shipping quotes exceeded the configured time budget."
  },
  {
    title: "Product image fallback used on mobile",
    service_name: "storefront-web",
    occurrence_count: 9,
    severity: "low",
    summary: "The storefront displayed a placeholder when the image request failed."
  },
  {
    title: "Discount lookup missed the cache",
    service_name: "checkout-api",
    occurrence_count: 6,
    severity: "low",
    summary: "Discounts were loaded from the database after a cache miss."
  }
];

export function storefrontIncidents(projects: MockRecord[], now: string): MockRecord[] {
  const ago = (minutes: number) => new Date(Date.parse(now) - minutes * 60_000).toISOString();
  return storeEvents.map((event) => {
    const project = projects[event.project]!;
    return {
      ...structuredClone(base.incidents),
      incident_id: event.id,
      project_id: project["project_id"],
      project_name: project["name"],
      project_color_tag: project["color_tag"],
      service_name: event.service,
      service_id: "svc_" + event.service,
      fingerprint: "sha256:" + createHash("sha256").update(event.title).digest("hex"),
      matched_fields: [...event.matchedFields],
      title: event.title,
      severity: event.severity,
      status: event.status,
      occurrence_count: event.count,
      created_at: ago(event.status === "regressed" ? 4320 : event.first),
      updated_at: ago(event.last),
      first_seen_at: ago(event.status === "regressed" ? 4320 : event.first),
      last_seen_at: ago(event.last),
      regressed_at: event.status === "regressed" ? ago(event.first) : null,
      resolved_at: event.status === "resolved" ? ago(event.last) : null,
      spike_detected_at: event.id === checkoutId ? ago(5) : null
    };
  });
}
export function storefrontImprovements(now: string): MockRecord[] {
  return improvements.map((item, i) => ({
    ...structuredClone(base.improvements),
    project_name: "Storefront",
    project_slug: "storefront",
    ...item,
    improvement_id: "imp_" + i,
    evidence: { kind: "warning_hotspot", normalized_message: item.title },
    related_incident_ids: i === 0 ? [checkoutId] : [],
    first_detected_at: new Date(Date.parse(now) - 3600000 * (i + 1)).toISOString(),
    last_detected_at: new Date(Date.parse(now) - (2 + 19 * i) * 60000).toISOString(),
    bundle_created_at: now,
    bundle_updated_at: now,
    created_at: now,
    updated_at: now
  }));
}
