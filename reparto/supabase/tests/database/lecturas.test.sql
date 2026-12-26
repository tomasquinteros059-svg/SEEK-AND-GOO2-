-- Lectura de documentos desde fotos: quién sube, quién ve, idempotencia, rutas y cierre.
begin;
select plan(16);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'carolina@cordillera.cl', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'matias@correo.cl', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'beatriz@elroble.cl', 'authenticated', 'authenticated');
insert into public.usuarios (id, nombre, telefono, correo) values
  ('00000000-0000-0000-0000-0000000000a1', 'Carolina Fuentes', '+56911111111', 'carolina@cordillera.cl'),
  ('00000000-0000-0000-0000-0000000000c1', 'Matías Rojas', '+56966666666', 'matias@correo.cl'),
  ('00000000-0000-0000-0000-0000000000b1', 'Beatriz Soto', '+56933333333', 'beatriz@elroble.cl');
insert into public.empresas (id, nombre, telefono_contacto) values
  ('00000000-0000-0000-0000-00000000e001', 'Despachos Cordillera SpA', '+56222222222'),
  ('00000000-0000-0000-0000-00000000e002', 'Ferretería El Roble', '+56244444444');
insert into public.membresias (usuario_id, empresa_id, rol) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000e001', 'admin'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000e001', 'conductor'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000e002', 'admin');
insert into public.cargas (id, empresa_id, archivo) values
  ('00000000-0000-0000-0000-0000000ca001', '00000000-0000-0000-0000-00000000e001', 'fotos'),
  ('00000000-0000-0000-0000-0000000ca002', '00000000-0000-0000-0000-00000000e002', 'otra');

set local role authenticated;

-- ===== Conductor (app) =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select is(public.crear_lectura('00000000-0000-0000-0000-0000000f1001', '00000000-0000-0000-0000-00000000e001', 'app',
  array['00000000-0000-0000-0000-00000000e001/00000000-0000-0000-0000-0000000f1001/1.jpg'], 'Guías de la mañana'), 'ok',
  'El conductor registra una lectura desde la app');
select is(public.crear_lectura('00000000-0000-0000-0000-0000000f1001', '00000000-0000-0000-0000-00000000e001', 'app',
  array['00000000-0000-0000-0000-00000000e001/00000000-0000-0000-0000-0000000f1001/1.jpg']), 'ya_recibido',
  'Si la app reintenta, no se duplica');
select throws_ok($$ select public.crear_lectura('00000000-0000-0000-0000-0000000f1002', '00000000-0000-0000-0000-00000000e001', 'panel',
  array['00000000-0000-0000-0000-00000000e001/00000000-0000-0000-0000-0000000f1002/1.jpg']) $$, '42501', null,
  'El conductor no sube como administrador');
select throws_ok($$ select public.crear_lectura('00000000-0000-0000-0000-0000000f1003', '00000000-0000-0000-0000-00000000e002', 'app',
  array['00000000-0000-0000-0000-00000000e002/00000000-0000-0000-0000-0000000f1003/1.jpg']) $$, '42501', null,
  'Nadie sube a una empresa donde no trabaja');
select throws_ok($$ select public.crear_lectura('00000000-0000-0000-0000-0000000f1004', '00000000-0000-0000-0000-00000000e001', 'app',
  array['00000000-0000-0000-0000-00000000e002/00000000-0000-0000-0000-0000000f1004/1.jpg']) $$, '22023', null,
  'Las fotos deben estar en la carpeta de su empresa y su lectura');
select throws_ok($$ select public.crear_lectura('00000000-0000-0000-0000-0000000f1005', '00000000-0000-0000-0000-00000000e001', 'app',
  array[]::text[]) $$, '22023', null, 'Sin fotos no hay lectura');
select is((select count(*)::int from public.lecturas), 1, 'El conductor ve su lectura');
select is(public.puedo_subir_lectura('00000000-0000-0000-0000-00000000e001'), true, 'El conductor puede subir fotos a su empresa');
select is(public.puedo_subir_lectura('00000000-0000-0000-0000-00000000e002'), false, '…y no a otra');
update public.lecturas set estado = 'usada';
reset role;
select is((select estado from public.lecturas where id = '00000000-0000-0000-0000-0000000f1001'), 'pendiente',
  'El conductor no cierra lecturas (eso es del administrador)');
-- La función de lectura (con la clave de servicio) deja la lectura lista.
update public.lecturas set estado = 'lista', tipo_documento = 'guia_despacho',
  filas = '[{"cliente":"Jumbo La Florida","guia":"G-1","bultos":"3"}]' where id = '00000000-0000-0000-0000-0000000f1001';
set local role authenticated;

-- ===== Administrador de otra empresa =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.lecturas), 0, 'Otra empresa no ve las lecturas');

-- ===== Administradora =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::int from public.lecturas), 1, 'La administradora ve lo que subió su conductor');
select is(public.crear_lectura('00000000-0000-0000-0000-0000000f2001', '00000000-0000-0000-0000-00000000e001', 'panel',
  array['00000000-0000-0000-0000-00000000e001/00000000-0000-0000-0000-0000000f2001/1.jpg',
        '00000000-0000-0000-0000-00000000e001/00000000-0000-0000-0000-0000000f2001/2.jpg']), 'ok',
  'La administradora sube un documento de dos fotos desde el panel');
select throws_ok($$ update public.lecturas set filas = '[]' where id = '00000000-0000-0000-0000-0000000f1001' $$, '42501', null,
  'Nadie cambia a mano lo que se leyó');
select throws_ok($$ update public.lecturas set estado = 'usada', carga_id = '00000000-0000-0000-0000-0000000ca002'
  where id = '00000000-0000-0000-0000-0000000f1001' $$, '42501', null, 'No se enlaza con la carga de otra empresa');
update public.lecturas set estado = 'usada', carga_id = '00000000-0000-0000-0000-0000000ca001' where id = '00000000-0000-0000-0000-0000000f1001';
select is((select estado from public.lecturas where id = '00000000-0000-0000-0000-0000000f1001'), 'usada',
  'La administradora marca la lectura como usada, con su carga');

select * from finish();
rollback;
