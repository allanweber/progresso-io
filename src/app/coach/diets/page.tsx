"use client";

import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, Search, UtensilsCrossed } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiFetch } from "@/lib/api-client";
import { pageQuery, useCatalogFilters } from "@/lib/catalog-filters";
import {
  DIET_ORIGIN_LABELS,
  dietListQuerySchema,
  formatGrams,
  formatKcal,
  type DietListResponse,
} from "@/lib/diets";

const PAGE_SIZE = 25;
const FILTERS = dietListQuerySchema.pick({ archived: true });

export default function DietsListPage() {
  const { searchInput, setSearchInput, filters, setFilters, query, page, goToPage } =
    useCatalogFilters(FILTERS);
  const listQuery = pageQuery(query, page, PAGE_SIZE);

  const { data, isLoading, isError, error, isFetching } = useQuery({
    queryKey: ["diets", listQuery],
    queryFn: () => apiFetch<DietListResponse>(`/api/diets?${listQuery}`),
    placeholderData: keepPreviousData,
  });

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">
            Dietas
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Monte e gerencie dietas reutilizáveis com refeições e alimentos.
          </p>
        </div>
        <Button asChild>
          <Link href="/coach/diets/new">
            <Plus className="size-4" />
            Nova dieta
          </Link>
        </Button>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-meta" />
          <Input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Buscar dieta…"
            className="pl-9"
          />
        </div>
        <Select
          value={filters.archived ? "all" : "active"}
          onValueChange={(v) => setFilters({ archived: v === "all" })}
        >
          <SelectTrigger className="w-full sm:w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Somente ativas</SelectItem>
            <SelectItem value="all">Incluir arquivadas</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        {total.toLocaleString("pt-BR")} dieta(s)
      </p>

      {isLoading ? (
        <div className="mt-3 rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground shadow-rest">
          Carregando dietas…
        </div>
      ) : isError ? (
        <div className="mt-3 rounded-2xl bg-card p-10 text-center text-sm text-destructive shadow-rest">
          {(error as Error).message}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-3 rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground shadow-rest">
          Nenhuma dieta encontrada. Crie a primeira com “Nova dieta”.
        </div>
      ) : (
        <>
          <ul className="mt-3 space-y-3">
            {items.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/coach/diets/${d.id}`}
                  className="flex items-center gap-4 rounded-2xl bg-card p-4 shadow-rest transition-colors hover:border-primary"
                >
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <UtensilsCrossed className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium text-foreground">
                        {d.name}
                      </span>
                      {d.origin === "base" && (
                        <Badge variant="base" className="font-medium">
                          {DIET_ORIGIN_LABELS.base}
                        </Badge>
                      )}
                      {d.archived && (
                        <Badge variant="warn" className="font-medium">
                          arquivada
                        </Badge>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {d.mealCount} refeição(ões) · {d.itemCount} alimento(s) ·
                      atualizada{" "}
                      {new Date(d.updatedAt).toLocaleDateString("pt-BR")}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                      <span>
                        <span className="font-semibold text-info-fg">
                          {formatGrams(d.totalProtein)}
                        </span>{" "}
                        <span className="text-muted-foreground">Prot</span>
                      </span>
                      <span>
                        <span className="font-semibold text-destructive">
                          {formatGrams(d.totalCarbohydrate)}
                        </span>{" "}
                        <span className="text-muted-foreground">Carb</span>
                      </span>
                      <span>
                        <span className="font-semibold text-amber-600">
                          {formatGrams(d.totalFat)}
                        </span>{" "}
                        <span className="text-muted-foreground">Gord</span>
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-heading text-lg font-bold text-primary">
                      {formatKcal(d.totalKcal)}
                    </div>
                    <div className="text-caption text-muted-foreground">kcal</div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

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
    </div>
  );
}
