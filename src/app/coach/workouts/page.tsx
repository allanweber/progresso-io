"use client";

import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Dumbbell, Plus, Search } from "lucide-react";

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
  WORKOUT_ORIGIN_LABELS,
  workoutListQuerySchema,
  type WorkoutListResponse,
} from "@/lib/workouts";

const PAGE_SIZE = 25;
const FILTERS = workoutListQuerySchema.pick({ archived: true });

export default function WorkoutsListPage() {
  const { searchInput, setSearchInput, filters, setFilters, query, page, goToPage } =
    useCatalogFilters(FILTERS);
  const listQuery = pageQuery(query, page, PAGE_SIZE);

  const { data, isLoading, isError, error, isFetching } = useQuery({
    queryKey: ["workouts", listQuery],
    queryFn: () => apiFetch<WorkoutListResponse>(`/api/workouts?${listQuery}`),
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
            Treinos
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Monte e gerencie programas de treino reutilizáveis com fichas e
            exercícios.
          </p>
        </div>
        <Button asChild>
          <Link href="/coach/workouts/new">
            <Plus className="size-4" />
            Novo treino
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
            placeholder="Buscar treino…"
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
            <SelectItem value="active">Somente ativos</SelectItem>
            <SelectItem value="all">Incluir arquivados</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        {total.toLocaleString("pt-BR")} treino(s)
      </p>

      {isLoading ? (
        <div className="mt-3 rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground shadow-rest">
          Carregando treinos…
        </div>
      ) : isError ? (
        <div className="mt-3 rounded-2xl bg-card p-10 text-center text-sm text-destructive shadow-rest">
          {(error as Error).message}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-3 rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground shadow-rest">
          Nenhum treino encontrado. Crie o primeiro com “Novo treino”.
        </div>
      ) : (
        <>
          <ul className="mt-3 space-y-3">
            {items.map((w) => (
              <li key={w.id}>
                <Link
                  href={`/coach/workouts/${w.id}`}
                  className="flex items-center gap-4 rounded-2xl bg-card p-4 shadow-rest transition-colors hover:border-primary"
                >
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Dumbbell className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium text-foreground">
                        {w.name}
                      </span>
                      {w.origin === "base" && (
                        <Badge variant="base" className="font-medium">
                          {WORKOUT_ORIGIN_LABELS.base}
                        </Badge>
                      )}
                      {w.archived && (
                        <Badge variant="warn" className="font-medium">
                          arquivado
                        </Badge>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {w.sessionCount} ficha(s) · {w.exerciseCount} exercício(s) ·
                      atualizado{" "}
                      {new Date(w.updatedAt).toLocaleDateString("pt-BR")}
                    </div>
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
