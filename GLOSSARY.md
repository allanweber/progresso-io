# Progresso

A coaching platform where coaches in a clinic prescribe workouts and diets to their alunos and follow their progress.

## Messaging

**Handoff**:
Sending a WhatsApp message by opening it, already written, in the coach's own WhatsApp through a `wa.me` link. The coach presses send, so the app knows it was opened, not that it was delivered.
_Avoid_: Sent, delivered, automatic sending

**Gated send**:
The one path for a WhatsApp template to an aluno. It checks the plan, the phone, the modality, and the template. If one check fails, it rejects the send and gives the reason.
_Avoid_: Notify, template send

**Automation runner**:
The daily job loop over the clinics that can receive a WhatsApp automation. It skips a clinic without WhatsApp on the plan. A job can also select only the clinics with the check-in reminder on for the day.
_Avoid_: Cron loop, scheduler

## Onboarding

**Student admission**:
The rules that let an aluno become or stay an active aluno of the clinic: the student cap, the contact rule, a unique e-mail and WhatsApp, and the owning coach. A new aluno, an edit, a reactivation, and a student import all obey these rules.
_Avoid_: Enrollment, registration (for the rules)

**Student cap**:
The maximum number of active alunos for the plan of the clinic. Archived alunos do not count. A reactivation counts as a new active aluno.
_Avoid_: Student limit, quota

**Contact rule**:
If the plan of the clinic has WhatsApp, an online aluno must have a WhatsApp number and an e-mail. If the plan has no WhatsApp, no contact is necessary. The rule uses the current plan, also on an edit.
_Avoid_: Contact requirement

**Student import**:
The coach adds many alunos to the clinic at one time from a spreadsheet file. An import adds alunos only. It does not send portal invites.
_Avoid_: Client import, bulk upload, migration

**Portal invite**:
The message that gives an aluno access to the student portal. After an import, the coach decides when to send it.
_Avoid_: Welcome message, activation

## Plans

**Entitlements**:
What the current plan of the clinic lets it use: the branded portal, WhatsApp, and the student cap. A downgrade hides a feature but keeps its data, so an upgrade shows it again.
_Avoid_: Plan features, permissions

## Training

**Workout**:
A coach-authored, reusable training program template ("Programa de treino") made of sessions.
_Avoid_: Plan, program, routine

**Session**:
One named block of a workout ("Ficha", e.g. "Ficha A · Peito e Tríceps") holding an ordered list of exercises.
_Avoid_: Routine, day, ficha (in code)

**Student workout**:
A versioned copy of a workout assigned to one aluno.
_Avoid_: Assigned plan

**Student diet**:
A versioned diet assigned to one aluno.
_Avoid_: Diet plan, meal plan

**Prescription**:
A student workout or a student diet.
_Avoid_: Plan, versioned plan

**Prescription lifecycle**:
The steps of a prescription: draft, publish, discard, and version. A student workout and a student diet obey the same rules.
_Avoid_: Plan lifecycle

**Base exercise**:
An exercise of the shared catalog every clinic sees.
_Avoid_: Global exercise, system exercise

**Custom exercise**:
An exercise a clinic registered for itself, visible only to that clinic.
_Avoid_: Private exercise

## Interop

**openGym plan**:
The shareable plan file of the external openGym app; a workout exports to one, each session becoming one of its routines.
_Avoid_: Plan (unqualified)

**openGym student**:
An aluno who uses the openGym app. When the coach publishes a new workout for this aluno, the aluno can also get it as an openGym plan.
_Avoid_: openGym user

**Catalog id**:
The permanent number of an exercise in the source catalogue. It is the `code` of a base exercise, so the openGym plan uses the same id for the same exercise.
_Avoid_: ExerciseDB id
