import type { DB } from "@/db";
import {
  addDays,
  computeCheckinDue,
  FREQUENCY_DAYS,
  todayYmd,
  weekdayNameOf,
} from "@/lib/calendar";
import { CHECKIN_PERIODO, type TemplateVars } from "@/lib/whatsapp-inbox";
import {
  delivered,
  eachStudent,
  runForWhatsappClinics,
} from "@/server/automation-runner";
import { students, whatsapp } from "@/server/dal";
import { logger } from "@/server/observability";
import type { TenantContext } from "@/server/tenant";

/**
 * WhatsApp event automations — the messages a clinic sends on its own behalf,
 * without a person on the other end typing. Two flavors:
 *
 * - **In-request events** (`notifyCheckinFeedback`, `notifyDietPublished`,
 *   `notifyWorkoutPublished`): fired from a coach's API request as a side effect,
 *   using the caller's own ctx. Best-effort — a messaging hiccup must never fail
 *   the coach's action. The gated send checks the plan.
 * - **The scheduled reminder** (`runCheckinReminders`): cross-tenant, runs from a
 *   cron with no session; it builds a per-clinic TenantContext (attributed to the
 *   clinic owner) so it can send on each clinic's behalf.
 *
 * All of them go through the gated send (`sendToStudent`), which checks the
 * plan and honors base + clinic templates everywhere. (The portal-access welcome is wired
 * directly in `sendPortalInvite`, which already owns the invite/e-mail flow.)
 */

async function notifyStudent(
  ctx: TenantContext,
  studentId: string,
  key: string,
  vars: TemplateVars = {},
): Promise<void> {
  try {
    await whatsapp.sendToStudent(ctx, studentId, { key, vars });
  } catch (error) {
    logger.error("whatsapp.event_notify_failed", { err: error, studentId, key });
  }
}

/** Notifies the student their coach answered a check-in (`{link}` → portal). */
export function notifyCheckinFeedback(
  ctx: TenantContext,
  studentId: string,
  portalUrl: string,
): Promise<void> {
  return notifyStudent(ctx, studentId, "checkin_feedback", { link: portalUrl });
}

/** Notifies the student a new diet was published (points them to the portal). */
export function notifyDietPublished(
  ctx: TenantContext,
  studentId: string,
): Promise<void> {
  return notifyStudent(ctx, studentId, "diet_published");
}

/** Notifies the student a new workout was published (points them to the portal). */
export async function notifyWorkoutPublished(
  ctx: TenantContext,
  studentId: string,
): Promise<void> {
  try {
    const student = await students.getStudent(ctx, studentId);
    await notifyStudent(
      ctx,
      studentId,
      student?.usesOpenGym ? "workout_published_opengym" : "workout_published",
    );
  } catch (error) {
    logger.error("whatsapp.event_notify_failed", { err: error, studentId });
  }
}

/**
 * Sends the `checkin_reminder` template to every active student who is due for a
 * check-in, in each clinic whose preferred check-in weekday is `today`.
 *
 * - Fires only for clinics where `today`'s weekday == `feedbackPreferredDay`,
 *   the clinic keeps `feedbackWhatsappReminder` on, and the plan includes
 *   WhatsApp.
 * - A student is "due" when their next check-in (`computeCheckinDue`, from their
 *   own history + the clinic cadence) is today or overdue.
 * - Coalesced: a student already reminded within the current cadence period is
 *   skipped (query-based, no extra column), so an overdue student isn't nagged
 *   daily. `{periodo}` comes from the clinic's `feedbackFrequency`.
 *
 * Idempotent within a period; safe to call more than once a day. Meant to be
 * triggered by a daily external cron (see /api/cron/whatsapp-reminders).
 */
export async function runCheckinReminders(
  database?: DB,
  today: string = todayYmd(),
): Promise<{ clinicsProcessed: number; remindersSent: number }> {
  let remindersSent = 0;

  const clinicsProcessed = await runForWhatsappClinics(
    "checkin_reminder",
    {
      database,
      filter: { preferredDay: weekdayNameOf(today), whatsappReminder: true },
    },
    async ({ ctx, frequency }) => {
      const periodStart = new Date(
        `${addDays(today, -(FREQUENCY_DAYS[frequency] - 1))}T00:00:00Z`,
      );
      const [roster, sends] = await Promise.all([
        students.listCheckinRoster(ctx),
        whatsapp.latestTemplateSends(ctx, ["checkin_reminder"]),
      ]);

      await eachStudent("checkin_reminder", roster, async (student) => {
        const reminded = sends.get(student.id)?.get("checkin_reminder");
        if (reminded && reminded >= periodStart) return;
        const due = computeCheckinDue({
          today,
          lastCheckinDate: student.lastCheckinDate,
          createdDate: todayYmd(student.createdAt),
          frequency,
        });
        if (!due.overdue && due.date > today) return;

        const result = await whatsapp.sendToStudent(ctx, student.id, {
          key: "checkin_reminder",
          vars: {
            nome: student.firstName,
            periodo: CHECKIN_PERIODO[frequency],
          },
        });
        if (delivered("checkin_reminder", student.id, result)) {
          remindersSent += 1;
        }
      });
    },
  );

  return { clinicsProcessed, remindersSent };
}
