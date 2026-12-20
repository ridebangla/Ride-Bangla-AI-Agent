/**
 * api-list.ts — tolerant unwrap of list endpoints.
 *
 * List routes answer with the paginated envelope { data: [...], pagination }
 * (src/lib/pagination.ts); older dashboard pages expected a bare array and
 * crashed ("x.map is not a function") on the first successful load. Accepts
 * a bare array, the envelope, or legacy { items | <key> } shapes; never
 * returns a non-array.
 */
export function asList<T = unknown>(body: unknown, legacyKey?: string): T[] {
  if (Array.isArray(body)) return body as T[];
  if (body && typeof body === "object") {
    const o = body as Record<string, unknown>;
    if (Array.isArray(o.data)) return o.data as T[];
    if (Array.isArray(o.items)) return o.items as T[];
    if (legacyKey && Array.isArray(o[legacyKey])) return o[legacyKey] as T[];
  }
  return [];
}

export interface ListPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function asPagination(body: unknown): ListPagination | null {
  if (body && typeof body === "object") {
    const p = (body as { pagination?: unknown }).pagination;
    if (p && typeof p === "object") return p as ListPagination;
  }
  return null;
}
