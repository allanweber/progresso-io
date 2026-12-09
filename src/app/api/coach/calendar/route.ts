import { NextResponse } from "next/server";

import { calendarEventInputSchema, calendarRangeSchema } from "@/lib/calendar";
import { calendarEvents, plans } from "@/server/dal";
import { CalendarValidationError } from "@/server/dal/calendar-events";
import { fieldConflict, forbidden } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

function calendarLocked() {
  return forbidden(
    "Seu plano não inclui o Calendário. Faça upgrade para usar a agenda.",
  );
}

export const GET = withCoach(
  "coach.calendar.list",
  { query: calendarRangeSchema },
  async ({ ctx, query }) => {
    if (!(await plans.getEntitlements(ctx)).calendar) return calendarLocked();
    return NextResponse.json(await calendarEvents.getCalendar(ctx, query));
  },
);

export const POST = withCoach(
  "coach.calendar.create",
  { body: calendarEventInputSchema },
  async ({ ctx, body }) => {
    if (!(await plans.getEntitlements(ctx)).calendar) return calendarLocked();

    try {
      const result = await calendarEvents.createEvent(ctx, body);
      logger.info("calendar.event_created", { eventId: result.id });
      return NextResponse.json({ event: { id: result.id } }, { status: 201 });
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
