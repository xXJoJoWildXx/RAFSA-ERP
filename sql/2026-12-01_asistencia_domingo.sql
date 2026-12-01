-- 2026-12-01 · Horas extra en domingo
--
-- El domingo es el día de descanso pagado: no se marca asistencia ni falta
-- porque se paga igual. Pero quien SÍ trabaja ese día cobra toda la jornada
-- como horas extra, y esa fila necesita existir en obra_attendance para
-- guardar las horas.
--
-- Se agrega el estado 'descanso' para esas filas. No cuenta como asistencia
-- ni como falta en ningún cálculo de nómina: sólo transporta las horas.
--
-- El segundo CHECK amarra 'descanso' al domingo. Sin él, una fila de martes
-- marcada 'descanso' escaparía del conteo de faltas y pagaría una semana que
-- no se trabajó.

begin;

alter table obra_attendance
  drop constraint if exists obra_attendance_status_check;

alter table obra_attendance
  add constraint obra_attendance_status_check
  check (status in ('present', 'absent', 'half_day', 'justified', 'bajada', 'descanso'));

alter table obra_attendance
  drop constraint if exists obra_attendance_descanso_solo_domingo;

-- extract(dow) = 0 es domingo en Postgres.
alter table obra_attendance
  add constraint obra_attendance_descanso_solo_domingo
  check (status <> 'descanso' or extract(dow from date) = 0);

commit;

-- Comprobación: debe devolver 0 filas.
-- select id, date, status from obra_attendance
-- where status = 'descanso' and extract(dow from date) <> 0;
