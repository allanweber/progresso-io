import type { DB } from "@/db";
import { computeCheckinDue, daysBetween, todayYmd } from "@/lib/calendar";
import { CHECKIN_PERIODO } from "@/lib/whatsapp-inbox";
import {
  countDelivered,
  eachStudent,
  runForWhatsappClinics,
} from "@/server/automation-runner";
import { notifications, students, whatsapp } from "@/server/dal";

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

  const clinicsProcessed = await runForWhatsappClinics(
    "student_nudge",
    { database },
    async ({ ctx, frequency }) => {
      const [roster, sends, coachAlerts] = await Promise.all([
        students.listCheckinRoster(ctx),
        whatsapp.latestTemplateSends(ctx, [
          "checkin_overdue",
          "student_inactive",
        ]),
        notifications.latestInactiveAlerts(ctx),
      ]);

      await eachStudent("student_nudge", roster, async (student) => {
        const createdDate = todayYmd(student.createdAt);
        const due = computeCheckinDue({
          today,
          lastCheckinDate: student.lastCheckinDate,
          createdDate,
          frequency,
        });
        if (due.daysOverdue < OVERDUE_GRACE_DAYS) return;

        const anchor = student.lastCheckinDate
          ? new Date(`${student.lastCheckinDate}T00:00:00Z`)
          : student.createdAt;
        const after = (sentAt: Date | undefined) => !!sentAt && sentAt > anchor;
        const studentSends = sends.get(student.id);
        const daysSinceLastCheckin = daysBetween(
          student.lastCheckinDate ?? createdDate,
          today,
        );
        const inactive = daysSinceLastCheckin >= INACTIVE_DAYS;

        if (!after(studentSends?.get("checkin_overdue"))) {
          const result = await whatsapp.sendToStudent(ctx, student.id, {
            key: "checkin_overdue",
            vars: {
              nome: student.firstName,
              periodo: CHECKIN_PERIODO[frequency],
            },
          });
          overdueNudgesSent += countDelivered("student_nudge", student.id, result);
        } else if (inactive && !after(studentSends?.get("student_inactive"))) {
          const result = await whatsapp.sendToStudent(ctx, student.id, {
            key: "student_inactive",
            vars: { nome: student.firstName },
          });
          inactiveNudgesSent += countDelivered("student_nudge", student.id, result);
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
      });
    },
  );

  return {
    clinicsProcessed,
    overdueNudgesSent,
    inactiveNudgesSent,
    coachAlertsSent,
  };
}
