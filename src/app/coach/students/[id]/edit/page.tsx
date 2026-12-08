"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { StudentForm } from "@/components/students/student-form";
import { apiFetch } from "@/lib/api-client";
import type { PlanUsageDto } from "@/lib/plans";
import type { StudentRosterDto } from "@/lib/students";

export default function EditStudentPage() {
  const { id } = useParams<{ id: string }>();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["student", id],
    queryFn: () =>
      apiFetch<{ student: StudentRosterDto }>(`/api/students/${id}`).then(
        (r) => r.student,
      ),
  });
  const usage = useQuery({
    queryKey: ["coach-plan-usage"],
    queryFn: () => apiFetch<PlanUsageDto>("/api/coach/plan-usage"),
  });

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href={`/coach/students/${id}`}
        className="text-body-dense text-meta transition-colors hover:text-primary"
      >
        ← Perfil do aluno
      </Link>
      <h1 className="mt-3 font-heading text-2xl font-bold text-foreground">
        Editar aluno
      </h1>

      <div className="mt-6 rounded-2xl bg-card p-6 shadow-rest">
        {isLoading || usage.isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : isError || usage.isError ? (
          <p className="text-sm text-destructive">{((error ?? usage.error) as Error).message}</p>
        ) : data && usage.data ? (
          <StudentForm student={data} hasWhatsapp={usage.data.whatsapp} />
        ) : null}
      </div>
    </div>
  );
}
