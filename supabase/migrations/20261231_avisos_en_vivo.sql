-- Avisos en vivo para Comandas, Cocina/Bar y Mesas. Solo agrega las tablas que falten a la
-- publicación de Supabase Realtime: no modifica datos. Se puede ejecutar más de una vez.
DO $$
DECLARE _t text;
BEGIN
  FOREACH _t IN ARRAY ARRAY['comandas', 'comanda_items', 'mesas'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = _t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', _t);
    END IF;
  END LOOP;
END $$;
