-- Guía firmada al entregar (pedido del cliente, 26-dic-2026): el Agente de Entregas también lee la guía
-- de la foto (número, bultos, firma o timbre, lo escrito a mano) y avisa si no calza con la entrega.
alter table public.clasificaciones_entrega
  add column guia_leida   text check (char_length(guia_leida) <= 60),
  add column bultos_leidos int check (bultos_leidos between 0 and 100000),
  add column firmada      boolean,          -- null: no se pudo saber (modo simulado o foto que no es la guía)
  add column nota_guia    text check (char_length(nota_guia) <= 300),
  add column calza        boolean;          -- null: no había con qué comparar
comment on column public.clasificaciones_entrega.calza is
  'false si la guía leída, los bultos o la firma no calzan con la entrega: el administrador debe revisarla.';
