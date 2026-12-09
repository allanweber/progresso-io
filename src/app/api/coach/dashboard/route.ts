import { NextResponse } from "next/server";

import { addDays, todayYmd, weekdayOf } from "@/lib/calendar";
import type { CalendarItemDto } from "@/lib/calendar";
import type {
  CoachDashboardDto,
  PendingDraftDto,
  WaWaitingDto,
} from "@/lib/coach-dashboard";
import { calendarEvents, plans, students, whatsapp } from "@/server/dal";
import { withCoach } from "@/server/guard";

export const GET = withCoach("coach.dashboard", async ({ ctx }) => {
  const [base, rosterCount, entitlements] = await Promise.all([
    students.getCoachDashboard(ctx),
    students.countStudents(ctx),
    plans.getEntitlements(ctx),
  ]);
  const canWhatsapp = entitlements.whatsapp;
  const canCalendar = entitlements.calendar;

  const [waWaitingRows, waQueuedRows, waWaitingTotal] = canWhatsapp
    ? await Promise.all([
        whatsapp.listWaiting(ctx),
        whatsapp.listQueued(ctx, 5),
        whatsapp.countAwaitingCoach(ctx),
      ])
    : [[], [], 0];
  const waByConversation = new Map<string, WaWaitingDto>();
  for (const c of waWaitingRows) {
    waByConversation.set(c.id, {
      conversationId: c.id,
      studentId: c.studentId,
      name: c.name,
      initials: c.initials,
      preview: c.lastMessagePreview,
    });
  }
  for (const m of waQueuedRows) {
    if (waByConversation.has(m.conversationId)) continue;
    waByConversation.set(m.conversationId, {
      conversationId: m.conversationId,
      studentId: m.studentId,
      name: m.name,
      initials: m.initials,
      preview: `Pronta para enviar: ${m.body}`,
    });
  }
  const waWaiting = [...waByConversation.values()].slice(0, 5);

  const pendingDrafts: PendingDraftDto[] = base.pendingDrafts.map((d) => ({
    id: d.id,
    studentId: d.studentId,
    firstName: d.firstName,
    lastName: d.lastName,
    kind: d.kind,
    updatedAt: d.updatedAt.toISOString(),
  }));

  let todayEvents: CalendarItemDto[] = [];
  let weekEvents: CalendarItemDto[] = [];
  if (canCalendar) {
    const today = todayYmd();
    const weekEnd = addDays(today, 6 - weekdayOf(today));
    const { items } = await calendarEvents.getCalendar(ctx, {
      from: today,
      to: weekEnd,
    });
    todayEvents = items.filter((i) => i.date === today);
    weekEvents = items.filter((i) => i.date > today);
  }

  const dashboard: CoachDashboardDto = {
    activeCount: base.activeCount,
    rosterCount,
    missingPlans: base.missingPlans.map((s) => ({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
      goal: s.goal,
      missingDiet: s.missingDiet,
      missingWorkout: s.missingWorkout,
    })),
    pendingCheckins: base.pendingCheckins,
    waWaiting,
    pendingDrafts,
    todayEvents,
    weekEvents,
    totals: { ...base.totals, waWaiting: waWaitingTotal },
  };
  return NextResponse.json(dashboard);
});
