-- Si la app se corta a la mitad del envío, reintenta con el mismo id y reemplaza sus propias fotos.
do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then return; end if;
  execute $p$
    create policy lecturas_fotos_reemplazar on storage.objects for update to authenticated
      using (bucket_id = 'lecturas' and owner_id = auth.uid()::text)
      with check (bucket_id = 'lecturas' and public.puedo_subir_lectura((storage.foldername(name))[1]))
  $p$;
end;
$$;
