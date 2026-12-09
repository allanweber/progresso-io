import { NextResponse } from "next/server";

import { calendarEventInputSchema } from "@/lib/calendar";
import { calendarEvents, plans } from "@/server/dal";
import { CalendarValidationError } from "@/server/dal/calendar-events";
import { fieldConflict, forbidden, idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

function calendarLocked() {
  return forbidden(
    "Seu plano não inclui o Calendário. Faça upgrade para usar a agenda.",
  );
}

export const PATCH = withCoach(
  "coach.calendar.update",
  { params: idParams, body: calendarEventInputSchema },
  async ({ ctx, params, body }) => {
    if (!(await plans.getEntitlements(ctx)).calendar) return calendarLocked();

    const { id } = params;

    try {
      const updated = await calendarEvents.updateEvent(ctx, id, body);
      if (!updated) return notFound("Evento não encontrado.");
      logger.info("calendar.event_updated", { eventId: id });
      return NextResponse.json({ event: { id: updated.id } });
    } catch (error) {
      if (error instanceof CalendarValidationError) {
        return fieldConflict("Aluno inválido.", {
          studentId: "Selecione um aluno da sua clínica.",
        });
      }
      throw error;
    }
  },
);

export const DELETE = withCoach(
  "coach.calendar.delete",
  { params: idParams },
  async ({ ctx, params }) => {
    if (!(await plans.getEntitlements(ctx)).calendar) return calendarLocked();

    const { id } = params;

    const removed = await calendarEvents.deleteEvent(ctx, id);
    if (!removed) return notFound("Evento não encontrado.");
    logger.info("calendar.event_deleted", { eventId: id });
    return NextResponse.json({ ok: true });
  },
);
