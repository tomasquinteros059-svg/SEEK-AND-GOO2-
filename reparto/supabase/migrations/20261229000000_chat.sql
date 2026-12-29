-- Escan · chat con la IA sobre los datos de los documentos leídos (pedido del cliente, 29-dic-2026).
-- La función `preguntar` responde solo con los datos de la persona. Aquí queda la conversación.
create table public.mensajes_chat (
  id         uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  rol        text not null check (rol in ('usuario', 'asistente')),
  texto      text not null check (char_length(texto) between 1 and 8000),
  modelo     text,
  costo_usd  numeric(10, 5) not null default 0,
  creado_en  timestamptz not null default now()
);
create index on public.mensajes_chat (usuario_id, creado_en desc);
comment on table public.mensajes_chat is 'Preguntas de cada persona sobre sus datos y las respuestas de la IA. Solo las escribe la función preguntar.';

-- Tope diario de preguntas por persona: protege el costo de la IA.
create or replace function public.tope_preguntas_diario() returns int language sql immutable as $$ select 150 $$;

alter table public.mensajes_chat enable row level security;
revoke all on public.mensajes_chat from anon, authenticated;
grant select, delete on public.mensajes_chat to authenticated;  -- ver y borrar su conversación
create policy mensajes_chat_mios on public.mensajes_chat for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
