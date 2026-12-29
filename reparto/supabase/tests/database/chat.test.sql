-- Chat: cada persona ve y borra solo su conversación; nadie escribe mensajes directo (los escribe la función).
begin;
select plan(5);
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'ana@correo.cl', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000e2', 'luis@correo.cl', 'authenticated', 'authenticated');
insert into public.usuarios (id, nombre, telefono, correo) values
  ('00000000-0000-0000-0000-0000000000e1', 'Ana Silva', '+56911112222', 'ana@correo.cl'),
  ('00000000-0000-0000-0000-0000000000e2', 'Luis Mora', '+56933334444', 'luis@correo.cl');
insert into public.mensajes_chat (usuario_id, rol, texto) values
  ('00000000-0000-0000-0000-0000000000e1', 'usuario', '¿Cuánto suman?'),
  ('00000000-0000-0000-0000-0000000000e1', 'asistente', 'Suman 10.000.'),
  ('00000000-0000-0000-0000-0000000000e2', 'usuario', 'Hola');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
select is((select count(*)::int from public.mensajes_chat), 2, 'Ana ve solo sus 2 mensajes');
select throws_ok($$ insert into public.mensajes_chat (usuario_id, rol, texto) values ('00000000-0000-0000-0000-0000000000e1', 'asistente', 'inventado') $$,
  '42501', null, 'nadie escribe respuestas de la IA a mano');
delete from public.mensajes_chat where usuario_id = '00000000-0000-0000-0000-0000000000e2';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated"}', true);
select is((select count(*)::int from public.mensajes_chat), 1, 'Ana no pudo borrar los mensajes de Luis');
delete from public.mensajes_chat;
select is((select count(*)::int from public.mensajes_chat), 0, 'Luis borra su conversación');
select is(public.tope_preguntas_diario(), 150, 'tope de 150 preguntas al día');
select * from finish();
rollback;
