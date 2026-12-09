import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { z } from "@/lib/validation";

function isSet(value: unknown): boolean {
  return value !== undefined && value !== false && value !== "";
}

export function readFilters<S extends z.ZodObject>(
  schema: S,
  params: URLSearchParams,
): z.output<S> {
  const valid: Record<string, string> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    const value = params.get(key);
    if (value !== null && z.safeParse(field, value).success) valid[key] = value;
  }
  return schema.parse(valid);
}

export function filterQuery(search: string, filters: object): string {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  for (const [key, value] of Object.entries(filters)) {
    if (isSet(value)) params.set(key, String(value));
  }
  return params.toString();
}

export function patchQuery(current: string, patch: object): string {
  const params = new URLSearchParams(current);
  for (const [key, value] of Object.entries(patch)) {
    if (isSet(value)) params.set(key, String(value));
    else params.delete(key);
  }
  params.delete("page");
  return params.toString();
}

export function pageQuery(query: string, page: number, pageSize: number): string {
  const params = new URLSearchParams(query);
  params.set("page", String(page));
  params.set("pageSize", String(pageSize));
  return params.toString();
}

export function useCatalogFilters<S extends z.ZodObject>(schema: S, debounceMs = 300) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.get("search") ?? "";
  const [searchInput, setSearchInput] = useState(search);
  const filters = useMemo(() => readFilters(schema, searchParams), [schema, searchParams]);
  const query = useMemo(() => filterQuery(search, filters), [search, filters]);
  const page = Number(searchParams.get("page")) || 1;

  const replaceQuery = useCallback(
    (patch: object) => {
      const next = patchQuery(searchParams.toString(), patch);
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  useEffect(() => {
    const next = searchInput.trim();
    if (next === search) return;
    const timer = setTimeout(() => replaceQuery({ search: next }), debounceMs);
    return () => clearTimeout(timer);
  }, [searchInput, search, debounceMs, replaceQuery]);

  function setFilters(patch: Partial<z.output<S>>) {
    replaceQuery(patch);
  }

  function clearSearch() {
    setSearchInput("");
    replaceQuery({ search: undefined });
  }

  function goToPage(next: number) {
    const params = new URLSearchParams(searchParams.toString());
    if (next > 1) params.set("page", String(next));
    else params.delete("page");
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return {
    searchInput,
    setSearchInput,
    search,
    clearSearch,
    filters,
    setFilters,
    query,
    page,
    goToPage,
  };
}
