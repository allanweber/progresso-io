ALTER TABLE "notification" DROP CONSTRAINT "notification_type_check";--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "photo_consent_at" timestamp;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "deletion_requested_at" timestamp;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_type_check" CHECK ("notification"."type" in ('anamnesis_completed', 'checkin_submitted', 'whatsapp_received', 'student_checkin_inactive', 'data_deletion_requested'));