-- Modo lector (pedido del cliente, 28-dic-2026): la app queda solo como lector de documentos y
-- creador de Excel. Lo de Reparto (entregas, rutas, agentes) no se borra: se oculta en la interfaz.
--
--   plantillas          las de cada persona: nombre del documento y sus columnas (las del Excel)
--   mi_espacio()        cada persona trabaja en su espacio personal (una «empresa» solo suya),
--                       así se reutilizan las lecturas, las fotos privadas y el tope de gasto
--   lecturas.modo       'entregas' (Reparto), 'plantilla' (la que eligió) o 'automatico' (la IA elige)

-- ---------------------------------------------------------------------------
-- Plantillas
-- ---------------------------------------------------------------------------
create or replace function public.columnas_validas(columnas jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select jsonb_typeof(columnas) = 'array'
    and jsonb_array_length(columnas) between 1 and 40
    and not exists (
      select 1 from jsonb_array_elements(columnas) c
      where jsonb_typeof(c) <> 'string' or char_length(btrim(c #>> '{}')) not between 1 and 60)
    and (select count(distinct lower(btrim(c #>> '{}'))) from jsonb_array_elements(columnas) c) = jsonb_array_length(columnas)
$$;

create table public.plantillas (
  id             uuid primary key default gen_random_uuid(),
  usuario_id     uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  nombre         text not null check (char_length(btrim(nombre)) between 2 and 60),
  descripcion    text check (char_length(descripcion) <= 300),  -- ayuda para la IA: qué documento es, qué fila es una línea
  columnas       jsonb not null check (public.columnas_validas(columnas)),
  creada_en      timestamptz not null default now(),
  actualizada_en timestamptz not null default now()
);
create unique index plantillas_nombre_unico on public.plantillas (usuario_id, lower(btrim(nombre)));
comment on table public.plantillas is 'Plantillas de Excel de cada persona: el nombre del documento y las columnas que la IA debe llenar.';

create or replace function public.tope_plantillas() returns int language sql immutable as $$ select 30 $$;

create or replace function public.cuidar_plantillas()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.plantillas p where p.usuario_id = new.usuario_id) >= public.tope_plantillas() then
    raise exception 'Puedes tener hasta % plantillas.', public.tope_plantillas() using errcode = '54000';
  end if;
  new.nombre := btrim(new.nombre);
  new.descripcion := nullif(btrim(coalesce(new.descripcion, '')), '');
  new.columnas := (select coalesce(jsonb_agg(btrim(c #>> '{}') order by n), '[]') from jsonb_array_elements(
    case when jsonb_typeof(new.columnas) = 'array' then new.columnas else '[]' end) with ordinality as x(c, n));
  new.actualizada_en := now();
  return new;
end;
$$;
create trigger plantillas_cuidar before insert or update on public.plantillas
  for each row execute function public.cuidar_plantillas();

alter table public.plantillas enable row level security;
revoke all on public.plantillas from anon, authenticated;
grant select, delete on public.plantillas to authenticated;
grant insert (nombre, descripcion, columnas) on public.plantillas to authenticated;
grant update (nombre, descripcion, columnas) on public.plantillas to authenticated;
create policy plantillas_mias on public.plantillas for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Espacio personal
-- ---------------------------------------------------------------------------
-- Devuelve el espacio personal de quien está conectado y lo crea la primera vez,
-- con tres plantillas de ejemplo que la persona puede cambiar o borrar.
create or replace function public.mi_espacio()
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  yo public.usuarios;
  espacio uuid;
begin
  if auth.uid() is null then raise exception 'Necesitas iniciar sesión.' using errcode = '42501'; end if;
  select * into yo from public.usuarios u where u.id = auth.uid();
  if yo.id is null then raise exception 'Completa tus datos primero.' using errcode = 'P0002'; end if;

  select e.id into espacio from public.empresas e
  join public.membresias m on m.empresa_id = e.id and m.usuario_id = yo.id and m.rol = 'admin'
  where e.creada_por = yo.id and e.configuracion @> '{"personal": true}'
  order by e.creada_en limit 1;
  if espacio is not null then return espacio; end if;

  perform pg_advisory_xact_lock(hashtext('mi_espacio:' || yo.id::text));
  select e.id into espacio from public.empresas e
  where e.creada_por = yo.id and e.configuracion @> '{"personal": true}' order by e.creada_en limit 1;
  if espacio is not null then return espacio; end if;

  insert into public.empresas (nombre, telefono_contacto, configuracion, creada_por)
  values (left(yo.nombre, 120), yo.telefono, '{"personal": true}', yo.id)
  returning id into espacio;
  insert into public.membresias (usuario_id, empresa_id, rol) values (yo.id, espacio, 'admin');

  if not exists (select 1 from public.plantillas p where p.usuario_id = yo.id) then
    insert into public.plantillas (usuario_id, nombre, descripcion, columnas) values
      (yo.id, 'Factura', 'Una fila por cada producto o servicio; los datos de la factura se repiten en cada fila.',
        '["N° factura", "Fecha", "RUT emisor", "Proveedor", "Descripción", "Cantidad", "Precio unitario", "Total línea", "Total factura"]'),
      (yo.id, 'Guía de despacho', 'Una fila por cada guía.',
        '["N° guía", "Fecha", "Cliente", "RUT cliente", "Dirección", "Comuna", "Bultos", "Detalle"]'),
      (yo.id, 'Lista de pedidos', 'Una fila por cada pedido o línea de la lista, aunque esté escrita a mano.',
        '["Cliente", "Dirección", "Producto", "Cantidad", "Teléfono", "Notas"]');
  end if;
  return espacio;
end;
$$;
revoke all on function public.mi_espacio() from public, anon;
grant execute on function public.mi_espacio() to authenticated;

-- ---------------------------------------------------------------------------
-- Lecturas con plantilla
-- ---------------------------------------------------------------------------
alter table public.lecturas
  add column modo         text not null default 'entregas' check (modo in ('entregas', 'plantilla', 'automatico')),
  add column plantilla_id uuid references public.plantillas (id) on delete set null,
  add column plantilla    text,   -- nombre de la plantilla que se usó (queda aunque la borren)
  add column columnas     jsonb;  -- columnas con que se leyó, en orden (las del Excel)

drop function public.crear_lectura(uuid, uuid, text, text[], text);
create or replace function public.crear_lectura(
  lectura uuid, empresa uuid, origen text, fotos text[], nota text default null,
  plantilla uuid default null, automatico boolean default false)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  hoy int;
  ruta text;
  modo text := 'entregas';
begin
  if auth.uid() is null then raise exception 'Necesitas iniciar sesión.' using errcode = '42501'; end if;
  if origen = 'panel' and not public.es_admin(empresa) then
    raise exception 'Solo el administrador sube documentos desde el panel.' using errcode = '42501';
  end if;
  if origen = 'app' and not public.es_miembro(empresa) then
    raise exception 'No trabajas en esta empresa.' using errcode = '42501';
  end if;
  if origen not in ('panel', 'app') then raise exception 'Origen desconocido.' using errcode = '22023'; end if;

  if exists (select 1 from public.lecturas l where l.id = lectura) then
    if exists (select 1 from public.lecturas l where l.id = lectura and l.creada_por = auth.uid()) then return 'ya_recibido'; end if;
    raise exception 'Ese identificador ya existe.' using errcode = '23505';
  end if;

  if plantilla is not null then
    if not exists (select 1 from public.plantillas p where p.id = plantilla and p.usuario_id = auth.uid()) then
      raise exception 'Esa plantilla no existe.' using errcode = '42501';
    end if;
    modo := 'plantilla';
  elsif automatico then
    if not exists (select 1 from public.plantillas p where p.usuario_id = auth.uid()) then
      raise exception 'Crea una plantilla primero.' using errcode = '22023';
    end if;
    modo := 'automatico';
  end if;

  if fotos is null or cardinality(fotos) not between 1 and 10 then
    raise exception 'Sube entre 1 y 10 fotos por documento.' using errcode = '22023';
  end if;
  foreach ruta in array fotos loop
    if ruta not like empresa::text || '/' || lectura::text || '/%' or ruta like '%..%' then
      raise exception 'Ruta de foto inválida.' using errcode = '22023';
    end if;
  end loop;

  select count(*) into hoy from public.lecturas l
  where l.empresa_id = empresa and l.creada_en >= now() - interval '1 day';
  if hoy >= public.tope_lecturas_diario() then
    raise exception 'Se alcanzó el tope de % documentos leídos en 24 horas.', public.tope_lecturas_diario()
      using errcode = '54000';
  end if;

  insert into public.lecturas (id, empresa_id, creada_por, origen, fotos, nota, modo, plantilla_id)
  values (lectura, empresa, auth.uid(), origen, fotos, nullif(left(trim(coalesce(nota, '')), 500), ''), modo, plantilla);
  return 'ok';
end;
$$;
revoke all on function public.crear_lectura(uuid, uuid, text, text[], text, uuid, boolean) from public, anon;
grant execute on function public.crear_lectura(uuid, uuid, text, text[], text, uuid, boolean) to authenticated;

-- Corregir a mano lo que leyó la IA antes de descargar el Excel (solo lecturas con plantilla).
create or replace function public.guardar_filas_lectura(lectura uuid, filas jsonb)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  l public.lecturas;
begin
  select * into l from public.lecturas x where x.id = lectura;
  if l.id is null or not (l.creada_por = auth.uid() or public.es_admin(l.empresa_id)) then
    raise exception 'No encontré ese documento.' using errcode = '42501';
  end if;
  if l.modo = 'entregas' or l.estado not in ('lista', 'usada') then
    raise exception 'Este documento no se puede corregir.' using errcode = '22023';
  end if;
  if jsonb_typeof(filas) <> 'array' or jsonb_array_length(filas) > 500 or exists (
    select 1 from jsonb_array_elements(filas) f
    where jsonb_typeof(f) <> 'object'
      or exists (select 1 from jsonb_each(f) c where jsonb_typeof(c.value) <> 'string' or char_length(c.value #>> '{}') > 2000
        or not (l.columnas ? c.key))) then
    raise exception 'Filas inválidas.' using errcode = '22023';
  end if;
  update public.lecturas x set filas = guardar_filas_lectura.filas, actualizada_en = now() where x.id = lectura;
  return 'ok';
end;
$$;
revoke all on function public.guardar_filas_lectura(uuid, jsonb) from public, anon;
grant execute on function public.guardar_filas_lectura(uuid, jsonb) to authenticated;
