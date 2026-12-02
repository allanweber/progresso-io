# Progresso

A coaching platform where coaches in a clinic prescribe workouts and diets to their alunos and follow their progress.

## Messaging

**Handoff**:
Sending a WhatsApp message by opening it, already written, in the coach's own WhatsApp through a `wa.me` link. The coach presses send, so the app knows it was opened, not that it was delivered.
_Avoid_: Sent, delivered, automatic sending

## Onboarding

**Student import**:
The coach adds many alunos to the clinic at one time from a spreadsheet file. An import adds alunos only. It does not send portal invites.
_Avoid_: Client import, bulk upload, migration

**Portal invite**:
The message that gives an aluno access to the student portal. After an import, the coach decides when to send it.
_Avoid_: Welcome message, activation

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
