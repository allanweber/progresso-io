import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-client";
import type { StudentRosterDto } from "@/lib/students";

export const studentKeys = {
  list: ["students"] as const,
  detail: (id: string) => ["student", id] as const,
  anamnesis: (id: string) => ["student-anamnesis", id] as const,
  notes: (id: string) => ["student-notes", id] as const,
  diet: (id: string) => ["student-diet", id] as const,
  dietVersion: (id: string, versionId: string) =>
    ["student-diet-version", id, versionId] as const,
  workout: (id: string) => ["student-workout", id] as const,
  workoutVersion: (id: string, versionId: string) =>
    ["student-workout-version", id, versionId] as const,
  checkins: (id: string) => ["coach-checkins", id] as const,
  checkin: (id: string, checkinId: string | null) =>
    ["coach-checkin", id, checkinId] as const,
  evaluation: (id: string, checkinId: string) =>
    ["coach-checkin-evaluation", id, checkinId] as const,
  evolution: (id: string) => ["coach-evolution", id] as const,
};

export const portalKeys = {
  profile: ["portal", "profile"] as const,
  privacy: ["portal", "privacy"] as const,
  diet: ["portal", "diet"] as const,
  dietVersion: (versionId: string | null) => ["portal", "diet", "version", versionId] as const,
  workout: ["portal", "workout"] as const,
  workoutVersion: (versionId: string | null) =>
    ["portal", "workout", "version", versionId] as const,
  checkin: ["portal", "checkin"] as const,
  checkinDetail: (checkinId: string | null) => ["portal", "checkin", "detail", checkinId] as const,
};

export function useStudent(id: string) {
  return useQuery({
    queryKey: studentKeys.detail(id),
    queryFn: () =>
      apiFetch<{ student: StudentRosterDto }>(`/api/students/${id}`).then(
        (r) => r.student,
      ),
  });
}
