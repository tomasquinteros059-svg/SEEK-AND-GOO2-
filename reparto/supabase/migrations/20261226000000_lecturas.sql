-- Lectura de documentos desde fotos (pedido del cliente, 26-dic-2026)
--
-- El administrador (panel) o el conductor (app) fotografían una guía de despacho, una lista de
-- pedidos u otro documento. La función `leer-documento` lee las fotos con IA y deja las filas con
-- las mismas columnas de la planilla de carga. Nada se crea solo: el administrador revisa la
-- vista previa de siempre y confirma (o descarga el Excel).
--
--   lecturas            una o varias fotos de un mismo documento, y lo que se leyó
--   bucket `lecturas`   fotos privadas: {empresa}/{lectura}/{n}.jpg

create table public.lecturas (
  id             uuid primary key,                       -- lo crea quien sube (idempotente si reintenta)
  empresa_id     uuid not null references public.empresas (id) on delete cascade,
  creada_por     uuid references public.usuarios (id) on delete set null,
  origen         text not null check (origen in ('panel', 'app')),
  estado         text not null default 'pendiente'
                   check (estado in ('pendiente', 'leyendo', 'lista', 'error', 'usada', 'descartada')),
  fotos          text[] not null check (cardinality(fotos) between 1 and 10),
  nota           text check (char_length(nota) <= 500),  -- lo que escribe quien fotografía (opcional)
  tipo_documento text check (tipo_documento in ('guia_despacho', 'lista_pedidos', 'guia_firmada', 'factura', 'otro', 'ilegible')),
  filas          jsonb not null default '[]'::jsonb,
  avisos         jsonb not null default '[]'::jsonb,
  modelo         text,
  costo_usd      numeric(10, 5) not null default 0,
  intentos       int not null default 0,
  error          text,
  carga_id       uuid references public.cargas (id) on delete set null,
  creada_en      timestamptz not null default now(),
  actualizada_en timestamptz not null default now()
);
create index on public.lecturas (empresa_id, creada_en desc);
create index on public.lecturas (estado) where estado = 'pendiente';
comment on table public.lecturas is 'Fotos de documentos leídas con IA. Las filas pasan por la vista previa de carga antes de crear entregas.';

-- Tope diario por empresa: protege el costo de la IA si algo sale mal (un botón apretado mil veces).
create or replace function public.tope_lecturas_diario()
returns int language sql immutable as $$ select 300 $$;

-- Registra una lectura con sus fotos ya subidas. Idempotente por id.
-- Administrador: desde el panel. Conductor (miembro activo): desde la app.
create or replace function public.crear_lectura(lectura uuid, empresa uuid, origen text, fotos text[], nota text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  hoy int;
  ruta text;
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
    raise exception 'Se alcanzó el tope de % documentos leídos en 24 horas para esta empresa.', public.tope_lecturas_diario()
      using errcode = '54000';
  end if;

  insert into public.lecturas (id, empresa_id, creada_por, origen, fotos, nota)
  values (lectura, empresa, auth.uid(), origen, fotos, nullif(left(trim(coalesce(nota, '')), 500), ''));
  return 'ok';
end;
$$;

-- ¿Puedo subir fotos a esta carpeta del bucket? (primera carpeta = empresa donde trabajo)
create or replace function public.puedo_subir_lectura(carpeta text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.membresias m
    where m.empresa_id::text = carpeta and m.usuario_id = auth.uid() and m.estado = 'activo'
  )
$$;

-- ---------------------------------------------------------------------------
-- Reglas de acceso
-- ---------------------------------------------------------------------------
alter table public.lecturas enable row level security;
revoke all on public.lecturas from anon, authenticated;
grant select on public.lecturas to authenticated;
grant update (estado, carga_id, actualizada_en) on public.lecturas to authenticated;

create policy lecturas_ver on public.lecturas for select to authenticated
  using (public.es_admin(empresa_id) or creada_por = auth.uid());
-- El administrador solo marca la lectura como usada (con su carga), descartada, o pendiente para leerla de nuevo.
create policy lecturas_admin_cerrar on public.lecturas for update to authenticated
  using (public.es_admin(empresa_id) and estado in ('lista', 'error', 'usada'))
  with check (public.es_admin(empresa_id) and estado in ('usada', 'descartada', 'pendiente')
    and (carga_id is null or exists (select 1 from public.cargas c where c.id = carga_id and c.empresa_id = lecturas.empresa_id)));

revoke all on function public.crear_lectura(uuid, uuid, text, text[], text) from public, anon;
grant execute on function public.crear_lectura(uuid, uuid, text, text[], text) to authenticated;
revoke all on function public.puedo_subir_lectura(text) from public, anon;
grant execute on function public.puedo_subir_lectura(text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.lecturas;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fotos de documentos: bucket privado
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('lecturas', 'lecturas', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do nothing;

  execute $p$
    create policy lecturas_fotos_subir on storage.objects for insert to authenticated
      with check (bucket_id = 'lecturas' and public.puedo_subir_lectura((storage.foldername(name))[1]))
  $p$;
  execute $p$
    create policy lecturas_fotos_ver on storage.objects for select to authenticated
      using (bucket_id = 'lecturas' and (
        owner_id = auth.uid()::text
        or exists (select 1 from public.lecturas l where l.id::text = (storage.foldername(name))[2] and public.es_admin(l.empresa_id))))
  $p$;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reloj: lee lo que quedó pendiente (por ejemplo, el conductor subió sin señal estable)
-- ---------------------------------------------------------------------------
create or replace function public.barrer_lecturas()
returns void
language plpgsql security definer set search_path = public, extensions, vault
as $$
declare
  url text;
  clave text;
begin
  if not exists (
    select 1 from public.lecturas
    where estado = 'pendiente' and intentos < 3 and creada_en < now() - interval '1 minute'
  ) then return; end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'reparto_url_funciones';
  select decrypted_secret into clave from vault.decrypted_secrets where name = 'reparto_clave_servicio';
  if url is null or clave is null then
    raise notice 'barrer_lecturas: faltan los secretos en Vault, no hago nada.';
    return;
  end if;
  perform net.http_post(url := rtrim(url, '/') || '/leer-documento',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || clave),
    body := jsonb_build_object('accion', 'barrer'));
end;
$$;
revoke all on function public.barrer_lecturas() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then return; end if;
  create extension if not exists pg_cron;
  perform cron.unschedule(j.jobname) from cron.job j where j.jobname = 'reparto_lecturas';
  perform cron.schedule('reparto_lecturas', '3-59/3 * * * *', 'select public.barrer_lecturas()');
end;
$$;
