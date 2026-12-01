-- 2026-12-01 · Al completar una obra se libera a su equipo
--
-- Una obra marcada como Completada (status = 'closed') ya no ocupa a nadie:
-- sus asignaciones se cierran para que los trabajadores queden libres y la
-- obra deje de aparecer en los perfiles worker, en la toma de asistencia y
-- en las órdenes de inventario y de proveedores.
--
-- Las filas de obra_assignments NO se borran: se les pone fecha de salida.
-- Ése es el historial — qué obras trabajó cada quien y hasta cuándo — y es
-- lo que alimenta el tab de Obras del perfil del empleado y el equipo que
-- la obra conserva.
--
-- La fecha de salida es la fecha real de término de la obra si está
-- capturada, y si no la de hoy en CDMX. Se usa hoy_cdmx() y no current_date
-- porque current_date es UTC en Supabase: una obra cerrada por la noche
-- guardaría la fecha de mañana y el frontend la leería como salida futura,
-- o sea como si el trabajador siguiera ahí.

begin;

create or replace function cerrar_asignaciones_obra_completada()
returns trigger
language plpgsql
as $$
declare
  fecha_salida date;
begin
  -- Sólo al ENTRAR a completada. Un update que deja el estado igual no
  -- vuelve a tocar fechas ya guardadas.
  if new.status = 'closed' and coalesce(old.status, '') <> 'closed' then
    fecha_salida := coalesce(new.end_date_actual, hoy_cdmx());

    -- Nunca antes de que empezara la asignación: una obra con fecha de
    -- término anterior al alta de alguien dejaría un rango invertido.
    update obra_assignments
       set assigned_to = greatest(fecha_salida, assigned_from)
     where obra_id = new.id
       and (assigned_to is null or assigned_to > fecha_salida);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_obra_completada_libera_equipo on obras;

create trigger trg_obra_completada_libera_equipo
after update of status on obras
for each row
execute function cerrar_asignaciones_obra_completada();

commit;

-- Comprobación: ninguna obra completada debe quedar con asignaciones
-- abiertas. Debe devolver 0 filas.
--
-- select o.name, count(*) as abiertas
-- from obras o join obra_assignments a on a.obra_id = o.id
-- where o.status = 'closed' and a.assigned_to is null
-- group by o.name;
