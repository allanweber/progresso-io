import type { DB } from "@/db";
import { computeCheckinDue, daysBetween, todayYmd } from "@/lib/calendar";
import { CHECKIN_PERIODO } from "@/lib/whatsapp-inbox";
import { delivered, runForEligibleClinics } from "@/server/automation-runner";
import { notifications, students, whatsapp } from "@/server/dal";
import { logger } from "@/server/observability";

const OVERDUE_GRACE_DAYS = 3;
const INACTIVE_DAYS = 14;

export async function runStudentInactivityNudges(
  database?: DB,
  today: string = todayYmd(),
): Promise<{
  clinicsProcessed: number;
  overdueNudgesSent: number;
  inactiveNudgesSent: number;
  coachAlertsSent: number;
}> {
  let overdueNudgesSent = 0;
  let inactiveNudgesSent = 0;
  let coachAlertsSent = 0;

  const clinicsProcessed = await runForEligibleClinics(
    "student_nudge",
    { database },
    async ({ ctx, frequency }) => {
      const [roster, sends, coachAlerts] = await Promise.all([
        students.listCheckinRoster(ctx),
        whatsapp.latestTemplateSends(ctx, ["checkin_overdue", "student_inactive"]),
        notifications.latestInactiveAlerts(ctx),
      ]);

      for (const student of roster) {
        try {
          const createdDate = todayYmd(student.createdAt);
          const due = computeCheckinDue({
            today,
            lastCheckinDate: student.lastCheckinDate,
            createdDate,
            frequency,
          });
          if (due.daysOverdue < OVERDUE_GRACE_DAYS) continue;

          const anchor = student.lastCheckinDate
            ? new Date(`${student.lastCheckinDate}T00:00:00Z`)
            : student.createdAt;
          const after = (sentAt: Date | undefined) => !!sentAt && sentAt > anchor;
          const studentSends = sends.get(student.id);
          const daysSinceLastCheckin = daysBetween(student.lastCheckinDate ?? createdDate, today);
          const inactive = daysSinceLastCheckin >= INACTIVE_DAYS;

          if (!after(studentSends?.get("checkin_overdue"))) {
            const result = await whatsapp.sendToStudent(ctx, student.id, {
              key: "checkin_overdue",
              vars: { nome: student.firstName, periodo: CHECKIN_PERIODO[frequency] },
            });
            if (delivered("student_nudge", student.id, result)) overdueNudgesSent += 1;
          } else if (inactive && !after(studentSends?.get("student_inactive"))) {
            const result = await whatsapp.sendToStudent(ctx, student.id, {
              key: "student_inactive",
              vars: { nome: student.firstName },
            });
            if (delivered("student_nudge", student.id, result)) inactiveNudgesSent += 1;
          } else if (inactive && !after(coachAlerts.get(student.id))) {
            await notifications.createNotification(ctx.db, {
              clinicId: ctx.clinicId,
              type: "student_checkin_inactive",
              data: {
                studentId: student.id,
                studentName: `${student.firstName} ${student.lastName}`.trim(),
                daysSinceLastCheckin,
              },
            });
            coachAlertsSent += 1;
          }
        } catch (error) {
          logger.error("student_nudge.failed", { err: error, studentId: student.id });
        }
      }
    },
  );

  return { clinicsProcessed, overdueNudgesSent, inactiveNudgesSent, coachAlertsSent };
}
