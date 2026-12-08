"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ChevronDown,
  ChevronUp,
  Plus,
  PlusCircle,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";

import { LibraryTabs } from "@/components/dashboard/library-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FavoriteButton } from "@/components/foods/favorite-button";
import { SubstituteBadge } from "@/components/foods/substitute-badge";
import { apiFetch } from "@/lib/api-client";
import {
  FOOD_SORTS,
  FOOD_TYPE_LABELS,
  ORIGIN_LABELS,
  type FoodGroupOption,
  type FoodListItemDto,
  type FoodListResponse,
  type FoodOrigin,
  type FoodType,
} from "@/lib/foods";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;
const CHIP =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const CHIP_OFF = "border-border bg-card text-foreground hover:border-primary";
const CHIP_ON = "border-foreground bg-foreground text-background";
const TYPE_CHIP_LABELS: Record<FoodType, string> = {
  ingrediente: "Ingredientes",
  preparacao: "Preparações",
};
type Sort = (typeof FOOD_SORTS)[number];

/** Compact per-100 g number: "131", "2,38", or "—" for a missing value. */
function fmt(v: number | null): string {
  if (v === null) return "—";
  const s = Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, "");
  return s.replace(".", ",");
}

function originVariant(origin: FoodOrigin): "base" | "clinic" {
  return origin === "base" ? "base" : "clinic";
}

function typeVariant(type: FoodType): "neutral" | "warn" {
  return type === "ingrediente" ? "neutral" : "warn";
}

const columnHelper = createColumnHelper<FoodListItemDto>();

export default function LibraryFoodsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Seed filter state from the URL so returning from a food's detail page
  // restores the exact filtered/sorted list the coach left.
  const [searchInput, setSearchInput] = useState(
    () => searchParams.get("search") ?? "",
  );
  const [search, setSearch] = useState(() => searchParams.get("search") ?? "");
  const [group, setGroup] = useState(() => searchParams.get("group") ?? "");
  const [type, setType] = useState<FoodType | "">(
    () => (searchParams.get("type") as FoodType | null) ?? "",
  );
  const [favoritesOnly, setFavoritesOnly] = useState(
    () => searchParams.get("favorite") === "true",
  );
  const [sort, setSort] = useState<Sort>(
    () => (searchParams.get("sort") as Sort | null) ?? "description",
  );
  const [dir, setDir] = useState<"asc" | "desc">(() =>
    searchParams.get("dir") === "desc" ? "desc" : "asc",
  );
  // The page lives in the URL, and paginating is a real navigation (push), so
  // browser back/forward walk the pages. The filters are mirrored with replace
  // instead — they must never build up history. Page 1 is the default, so it
  // stays out of the URL.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const page = Number(searchParams.get("page")) || 1;

  function goToPage(next: number) {
    const p = new URLSearchParams(searchParams.toString());
    if (next > 1) p.set("page", String(next));
    else p.delete("page");
    const qs = p.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  // Debounce the free-text search so we don't refetch on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Mirror the active filters into the URL (replace, no history spam) so the
  // list is restorable on back-navigation and shareable as a link.
  // On mount the URL already carries these filters (the state was seeded from
  // it), so skip that pass: writing here would strip the ?page= the coach
  // arrived on. A later write is a real filter change, and it drops the page —
  // new filters start at the first page.
  const firstMirror = useRef(true);
  useEffect(() => {
    if (firstMirror.current) {
      firstMirror.current = false;
      return;
    }
    const p = new URLSearchParams();
    if (search) p.set("search", search);
    if (group) p.set("group", group);
    if (type) p.set("type", type);
    if (favoritesOnly) p.set("favorite", "true");
    if (!search) {
      if (sort !== "description") p.set("sort", sort);
      if (dir !== "asc") p.set("dir", dir);
    }
    const qs = p.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [search, group, type, favoritesOnly, sort, dir, pathname, router]);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (search) p.set("search", search);
    if (group) p.set("group", group);
    if (type) p.set("type", type);
    if (favoritesOnly) p.set("favorite", "true");
    // A search ranks by relevance, so the column sort only applies when idle.
    if (!search) {
      p.set("sort", sort);
      p.set("dir", dir);
    }
    p.set("page", String(page));
    p.set("pageSize", String(PAGE_SIZE));
    return p.toString();
  }, [search, group, type, favoritesOnly, sort, dir, page]);

  const { data, isLoading, isError, error, isFetching } = useQuery({
    queryKey: ["foods", query],
    queryFn: () => apiFetch<FoodListResponse>(`/api/foods?${query}`),
    placeholderData: keepPreviousData,
  });

  const { data: groups } = useQuery({
    queryKey: ["food-groups"],
    queryFn: () =>
      apiFetch<{ groups: FoodGroupOption[] }>("/api/foods/groups").then(
        (r) => r.groups,
      ),
    staleTime: Infinity,
  });

  const items = useMemo(() => data?.items ?? [], [data]);
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const narrowed = Boolean(search || group || type || favoritesOnly);
  const groupName = groups?.find((g) => g.slug === group)?.name ?? group;

  function toggleSort(col: Sort) {
    if (search) return; // sort is disabled while searching (ranked by relevance)
    if (sort === col) setDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDir(col === "description" ? "asc" : "desc");
    }
  }

  const sortIcon = (col: Sort) =>
    sort === col && !search ? (
      dir === "asc" ? (
        <ChevronUp className="inline size-3" />
      ) : (
        <ChevronDown className="inline size-3" />
      )
    ) : null;

  const numHeader = (label: string, col: Sort) => (
    <button
      type="button"
      onClick={() => toggleSort(col)}
      className="ml-auto flex items-center gap-1 hover:text-foreground"
    >
      {label}
      {sortIcon(col)}
    </button>
  );

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: "favorite",
        header: "",
        cell: (ctx) => (
          <FavoriteButton
            foodId={ctx.row.original.id}
            isFavorite={ctx.row.original.isFavorite}
          />
        ),
      }),
      columnHelper.accessor("description", {
        id: "description",
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("description")}
            className="flex items-center gap-1 hover:text-foreground"
          >
            Alimento {sortIcon("description")}
          </button>
        ),
        cell: (ctx) => {
          const f = ctx.row.original;
          return (
            <div className="min-w-0">
              <div className="break-words font-medium text-foreground">
                {f.description}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-meta">
                {f.code && <span className="truncate">{f.code}</span>}
                <SubstituteBadge count={f.substituteCount} />
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor("groupName", {
        id: "group",
        header: "Grupo",
        cell: (ctx) => (
          <span className="text-body-dense text-text-secondary">{ctx.getValue()}</span>
        ),
      }),
      columnHelper.accessor("type", {
        id: "type",
        header: "Tipo",
        cell: (ctx) => (
          <Badge variant={typeVariant(ctx.getValue())} className="font-medium">
            {FOOD_TYPE_LABELS[ctx.getValue()]}
          </Badge>
        ),
      }),
      columnHelper.accessor("energyKcal", {
        id: "energyKcal",
        header: () => numHeader("kcal", "energyKcal"),
        cell: (ctx) => (
          <div className="text-right tabular-nums">{fmt(ctx.getValue())}</div>
        ),
      }),
      columnHelper.accessor("protein", {
        id: "protein",
        header: () => numHeader("Prot.", "protein"),
        cell: (ctx) => (
          <div className="text-right tabular-nums text-text-secondary">
            {fmt(ctx.getValue())}
          </div>
        ),
      }),
      columnHelper.accessor("carbohydrate", {
        id: "carbohydrate",
        header: () => numHeader("Carb.", "carbohydrate"),
        cell: (ctx) => (
          <div className="text-right tabular-nums text-text-secondary">
            {fmt(ctx.getValue())}
          </div>
        ),
      }),
      columnHelper.accessor("fat", {
        id: "fat",
        header: () => numHeader("Gord.", "fat"),
        cell: (ctx) => (
          <div className="text-right tabular-nums text-text-secondary">
            {fmt(ctx.getValue())}
          </div>
        ),
      }),
      columnHelper.accessor("origin", {
        id: "origin",
        header: "Origem",
        cell: (ctx) => (
          <Badge variant={originVariant(ctx.getValue())} className="font-medium">
            {ORIGIN_LABELS[ctx.getValue()]}
          </Badge>
        ),
      }),
    ],
    // toggleSort/sortIcon close over search/sort/dir; rebuild when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [search, sort, dir],
  );

  const table = useReactTable({
    data: items,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="mx-auto max-w-6xl">
      <LibraryTabs subtitle="Consulte a tabela de composição de alimentos." />

      <p className="mt-4 text-sm text-muted-foreground">
        {data ? `${total.toLocaleString("pt-BR")} alimentos · valores por 100 g` : "\u00a0"}
      </p>

      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-meta" />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Buscar alimento…"
          aria-label="Buscar alimento"
          className="h-12 w-full rounded-2xl border border-border bg-card pl-10 pr-24 text-base text-foreground outline-none placeholder:text-meta focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
        />
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
          {narrowed && data && (
            <span
              role="status"
              aria-label={`${total} alimentos`}
              className="rounded-full bg-surface-light px-2 py-0.5 text-xs font-semibold tabular-nums text-text-secondary"
            >
              {total.toLocaleString("pt-BR")}
            </span>
          )}
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              aria-label="Limpar busca"
              className="flex size-8 items-center justify-center rounded-full bg-surface-light text-text-secondary hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      <div
        className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden"
        aria-label="Filtros"
      >
        <button
          type="button"
          onClick={() => setFiltersOpen(true)}
          aria-haspopup="dialog"
          className={cn(CHIP, group ? CHIP_ON : CHIP_OFF)}
        >
          <SlidersHorizontal className="size-4" />
          Filtros
          {group ? (
            <span className="rounded-full bg-background px-1.5 text-xs text-foreground">1</span>
          ) : null}
        </button>
        {group && (
          <button
            type="button"
            onClick={() => setGroup("")}
            aria-label={`Remover filtro: ${groupName}`}
            className={cn(CHIP, CHIP_ON)}
          >
            {groupName}
            <X className="size-3.5" />
          </button>
        )}
        <button
          type="button"
          aria-pressed={favoritesOnly}
          onClick={() => setFavoritesOnly((v) => !v)}
          className={cn(CHIP, favoritesOnly ? CHIP_ON : CHIP_OFF)}
        >
          <Star className={cn("size-4", favoritesOnly && "fill-amber-400 text-amber-400")} />
          Favoritos
          {favoritesOnly && <X className="size-3.5" />}
        </button>
        {(["ingrediente", "preparacao"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={type === t}
            onClick={() => setType(type === t ? "" : t)}
            className={cn(CHIP, type === t ? CHIP_ON : CHIP_OFF)}
          >
            {TYPE_CHIP_LABELS[t]}
            {type === t && <X className="size-3.5" />}
          </button>
        ))}
      </div>

      <Link
        href="/coach/library/foods/new"
        className="group mt-3 flex items-center gap-3 rounded-2xl bg-card p-3 shadow-rest transition-colors hover:ring-1 hover:ring-primary"
      >
        <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-surface-light text-muted-foreground">
          <PlusCircle className="size-6" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground">Criar alimento próprio</p>
          <p className="text-sm text-muted-foreground">
            Nome, grupo e valores nutricionais por 100 g
          </p>
        </div>
        <Plus className="size-5 shrink-0 text-foreground" aria-hidden />
      </Link>

      {isLoading ? (
        <div className="mt-3 rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground shadow-rest">
          Carregando alimentos…
        </div>
      ) : isError ? (
        <div className="mt-3 rounded-2xl bg-card p-10 text-center text-sm text-destructive shadow-rest">
          {(error as Error).message}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-3 rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground shadow-rest">
          {favoritesOnly
            ? "Nenhum alimento favoritado ainda. Toque na estrela de um alimento para favoritá-lo."
            : "Nenhum alimento encontrado com esses filtros."}
        </div>
      ) : (
        <>
          {/* Mobile + tablet: a card per food. */}
          <ul className="mt-3 space-y-3 lg:hidden">
            {items.map((f) => (
              <li key={f.id}>
                <Link
                  href={`/coach/library/foods/${f.id}`}
                  className="block rounded-2xl bg-card p-4 shadow-rest transition-colors hover:border-primary"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 break-words font-medium text-foreground">
                      {f.description}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge
                        variant={originVariant(f.origin)}
                        className="font-medium"
                      >
                        {ORIGIN_LABELS[f.origin]}
                      </Badge>
                      <FavoriteButton foodId={f.id} isFavorite={f.isFavorite} />
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Badge variant={typeVariant(f.type)} className="font-medium">
                      {FOOD_TYPE_LABELS[f.type]}
                    </Badge>
                    <span className="min-w-0 truncate text-xs text-meta">
                      {f.groupName}
                    </span>
                    <SubstituteBadge count={f.substituteCount} />
                  </div>
                  <dl className="mt-3 grid grid-cols-4 gap-2 border-t border-border-light pt-3 text-center text-body-dense">
                    {[
                      ["kcal", f.energyKcal],
                      ["Prot.", f.protein],
                      ["Carb.", f.carbohydrate],
                      ["Gord.", f.fat],
                    ].map(([label, value]) => (
                      <div key={label as string}>
                        <dt className="text-caption text-meta">{label}</dt>
                        <dd className="tabular-nums text-text-secondary">
                          {fmt(value as number | null)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </Link>
              </li>
            ))}
          </ul>

          {/* Desktop: the full TanStack table. table-fixed + a colgroup keep
              the numeric columns compact and let the description truncate, so
              the eight columns fit the container instead of overflowing. */}
          <div className="mt-3 hidden overflow-x-auto rounded-2xl bg-card shadow-rest lg:block">
            <Table className="table-fixed">
              <colgroup>
                <col className="w-9" />
                <col />
                <col className="w-32" />
                <col className="w-24" />
                <col className="w-14" />
                <col className="w-14" />
                <col className="w-14" />
                <col className="w-14" />
                <col className="w-16" />
              </colgroup>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id} className="border-border">
                    {hg.headers.map((header) => (
                      <TableHead key={header.id}>
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    onClick={() =>
                      router.push(`/coach/library/foods/${row.original.id}`)
                    }
                    className="cursor-pointer hover:bg-surface-light"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="align-top">
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              Página {page} de {totalPages}
              {isFetching && " · atualizando…"}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => goToPage(page - 1)}
                disabled={page <= 1}
                className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-text-secondary transition-colors hover:border-primary disabled:cursor-not-allowed disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                onClick={() => goToPage(page + 1)}
                disabled={page >= totalPages}
                className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-text-secondary transition-colors hover:border-primary disabled:cursor-not-allowed disabled:opacity-40"
              >
                Próxima
              </button>
            </div>
          </div>
        </>
      )}

      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Filtros</DialogTitle>
          </DialogHeader>

          <section className="mt-2">
            <h4 className="text-caption font-semibold uppercase tracking-wide text-meta">Grupo</h4>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={!group}
                onClick={() => setGroup("")}
                className={cn(CHIP, !group ? CHIP_ON : CHIP_OFF)}
              >
                Qualquer grupo
              </button>
              {(groups ?? []).map((g) => (
                <button
                  key={g.slug}
                  type="button"
                  aria-pressed={group === g.slug}
                  onClick={() => setGroup(g.slug)}
                  className={cn(CHIP, group === g.slug ? CHIP_ON : CHIP_OFF)}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </section>

          <div className="mt-6 flex flex-col gap-2">
            <Button onClick={() => setFiltersOpen(false)}>Pronto</Button>
            {group && (
              <Button variant="ghost" onClick={() => setGroup("")}>
                Limpar filtros
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
