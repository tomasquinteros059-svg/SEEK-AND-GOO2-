-- Modo lector: espacio personal, plantillas propias, lecturas con plantilla y corrección a mano.
begin;
select plan(18);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'daniela@correo.cl', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d2', 'pablo@correo.cl', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d3', 'sindatos@correo.cl', 'authenticated', 'authenticated');
insert into public.usuarios (id, nombre, telefono, correo) values
  ('00000000-0000-0000-0000-0000000000d1', 'Daniela Pérez', '+56912345678', 'daniela@correo.cl'),
  ('00000000-0000-0000-0000-0000000000d2', 'Pablo Díaz', '+56987654321', 'pablo@correo.cl');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);

create temp table e as select public.mi_espacio() as id;
grant select on e to authenticated;
select is(public.mi_espacio(), (select id from e), 'mi_espacio devuelve siempre el mismo espacio');
select ok(public.es_admin((select id from e)), 'Daniela administra su espacio personal');
select is((select count(*)::int from public.plantillas), 3, 'el espacio nuevo trae 3 plantillas de ejemplo');

insert into public.plantillas (nombre, columnas) values ('  Boleta  ', '[" N° boleta ", "Fecha", "Total"]');
select is((select columnas from public.plantillas where nombre = 'Boleta'), '["N° boleta", "Fecha", "Total"]'::jsonb,
  'el nombre y las columnas se guardan sin espacios sobrantes');
select throws_ok($$ insert into public.plantillas (nombre, columnas) values ('Repetida', '["Fecha", "fecha"]') $$,
  '23514', null, 'no acepta columnas repetidas');
select throws_ok($$ insert into public.plantillas (nombre, columnas) values ('Vacía', '[]') $$,
  '23514', null, 'no acepta una plantilla sin columnas');
select throws_ok($$ insert into public.plantillas (nombre, columnas) values ('boleta', '["A"]') $$,
  '23505', null, 'no acepta dos plantillas con el mismo nombre');
select throws_ok($$ insert into public.plantillas (usuario_id, nombre, columnas) values ('00000000-0000-0000-0000-0000000000d2', 'Ajena', '["A"]') $$,
  '42501', null, 'no puede crear plantillas a nombre de otra persona');

create temp table p as select id from public.plantillas where nombre = 'Boleta';
grant select on p to authenticated;
select is(public.crear_lectura('00000000-0000-0000-0000-0000000f3001', (select id from e), 'app',
  array[(select id from e)::text || '/00000000-0000-0000-0000-0000000f3001/1.jpg'], null, (select id from p)), 'ok',
  'crea una lectura con su plantilla');
select is((select modo from public.lecturas where id = '00000000-0000-0000-0000-0000000f3001'), 'plantilla', 'queda en modo plantilla');
select is(public.crear_lectura('00000000-0000-0000-0000-0000000f3002', (select id from e), 'panel',
  array[(select id from e)::text || '/00000000-0000-0000-0000-0000000f3002/1.jpg'], null, null, true), 'ok',
  'crea una lectura en que la IA elige la plantilla');
select is((select modo from public.lecturas where id = '00000000-0000-0000-0000-0000000f3002'), 'automatico', 'queda en modo automático');

-- La lectura terminó (lo hace la función con la clave de servicio).
reset role;
update public.lecturas set estado = 'lista', columnas = '["N° boleta", "Fecha", "Total"]', filas = '[{"N° boleta": "1", "Fecha": "", "Total": "990"}]'
where id = '00000000-0000-0000-0000-0000000f3001';
set local role authenticated;

select is(public.guardar_filas_lectura('00000000-0000-0000-0000-0000000f3001', '[{"N° boleta": "1", "Fecha": "28-12-2026", "Total": "990"}]'), 'ok',
  'corrige a mano lo leído');
select throws_ok($$ select public.guardar_filas_lectura('00000000-0000-0000-0000-0000000f3001', '[{"Otra": "x"}]') $$,
  '22023', null, 'no acepta columnas que no son de la plantilla');

-- ===== Pablo no ve nada de Daniela =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
select isnt(public.mi_espacio(), (select id from e), 'Pablo tiene su propio espacio');
select is((select count(*)::int from public.plantillas where nombre = 'Boleta'), 0, 'Pablo no ve las plantillas de Daniela');
select throws_ok($$ select public.crear_lectura('00000000-0000-0000-0000-0000000f3003', public.mi_espacio(), 'app',
  array[public.mi_espacio()::text || '/00000000-0000-0000-0000-0000000f3003/1.jpg'], null, (select id from p)) $$,
  '42501', null, 'Pablo no puede usar la plantilla de Daniela');

-- ===== Sin datos personales no hay espacio =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d3","role":"authenticated"}', true);
select throws_ok($$ select public.mi_espacio() $$, 'P0002', null, 'sin datos personales primero hay que completarlos');

select * from finish();
rollback;
