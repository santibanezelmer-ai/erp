-- ============================================================================
-- Migración: 20261230_kds_cocina_bar.sql
-- Propósito: Dos estaciones de preparación en el KDS: COCINA y BAR.
--   1. estaciones_cocina.codigo: identifica las dos estaciones del sistema.
--   2. productos.estacion_cocina_id: área asignada en el catálogo (NULL = Cocina).
--   3. comanda_items.estacion_id: área del ítem al momento de pedirlo.
--   4. Trigger: completa el área del ítem desde el catálogo, venga de donde venga.
--   5. obtener_estaciones_kds(): devuelve (y crea si faltan) las dos estaciones.
-- Reutiliza las tablas y columnas existentes; solo crea lo que falte.
-- No borra ni modifica pedidos. Idempotente: se puede ejecutar más de una vez.
-- ============================================================================

BEGIN;

-- ── 1. Estaciones ───────────────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.estaciones_cocina') IS NULL THEN
    CREATE TABLE public.estaciones_cocina (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      negocio_id uuid NOT NULL,
      sucursal_id uuid,
      nombre text NOT NULL,
      color text NOT NULL DEFAULT '#f97316',
      orden int NOT NULL DEFAULT 0,
      activa boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE public.estaciones_cocina ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "estaciones_all" ON public.estaciones_cocina FOR ALL TO authenticated
      USING (negocio_id = current_negocio_id())
      WITH CHECK (negocio_id = current_negocio_id());
    REVOKE ALL ON public.estaciones_cocina FROM anon;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.estaciones_cocina TO authenticated;
    GRANT ALL ON public.estaciones_cocina TO service_role;
  END IF;
END $$;

-- 'cocina' | 'bar'; NULL en cualquier otra estación propia del comercio
ALTER TABLE public.estaciones_cocina ADD COLUMN IF NOT EXISTS codigo text;

CREATE UNIQUE INDEX IF NOT EXISTS estaciones_cocina_negocio_codigo_key
  ON public.estaciones_cocina (negocio_id, codigo);

-- ── 2 y 3. Área en catálogo y en cada ítem de comanda ───────────────────────
ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS estacion_cocina_id uuid
  REFERENCES public.estaciones_cocina(id) ON DELETE SET NULL;

ALTER TABLE public.comanda_items
  ADD COLUMN IF NOT EXISTS estacion_id uuid
  REFERENCES public.estaciones_cocina(id) ON DELETE SET NULL;

-- ── 4. Distribución automática según el catálogo ────────────────────────────
CREATE OR REPLACE FUNCTION public.asignar_estacion_comanda_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  SELECT p.estacion_cocina_id INTO NEW.estacion_id
    FROM public.productos p
   WHERE p.id = NEW.producto_id AND p.negocio_id = NEW.negocio_id;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.asignar_estacion_comanda_item() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS ci_asignar_estacion ON public.comanda_items;
CREATE TRIGGER ci_asignar_estacion
  BEFORE INSERT ON public.comanda_items
  FOR EACH ROW
  WHEN (NEW.estacion_id IS NULL AND NEW.producto_id IS NOT NULL AND NEW.requiere_preparacion)
  EXECUTE FUNCTION public.asignar_estacion_comanda_item();

-- ── 5. Estaciones del comercio en sesión ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.obtener_estaciones_kds()
RETURNS TABLE (id uuid, codigo text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  _nid uuid := public.current_negocio_id();
  _cod text;
BEGIN
  IF auth.uid() IS NULL OR _nid IS NULL
     OR _nid = '00000000-0000-0000-0000-000000000000'::uuid THEN
    RAISE EXCEPTION 'Sin negocio asociado al usuario';
  END IF;

  FOREACH _cod IN ARRAY ARRAY['cocina', 'bar'] LOOP
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.estaciones_cocina e WHERE e.negocio_id = _nid AND e.codigo = _cod
    );

    -- Si el comercio ya tenía una estación con ese nombre, se aprovecha
    BEGIN
      UPDATE public.estaciones_cocina e
         SET codigo = _cod
       WHERE e.id = (
         SELECT x.id FROM public.estaciones_cocina x
          WHERE x.negocio_id = _nid
            AND x.codigo IS NULL
            AND x.sucursal_id IS NULL
            AND lower(trim(x.nombre)) = _cod
          ORDER BY x.created_at
          LIMIT 1
       );
      IF NOT FOUND THEN
        INSERT INTO public.estaciones_cocina (negocio_id, nombre, color, orden, codigo)
        VALUES (
          _nid,
          initcap(_cod),
          CASE _cod WHEN 'bar' THEN '#0ea5e9' ELSE '#f97316' END,
          CASE _cod WHEN 'bar' THEN 2 ELSE 1 END,
          _cod
        );
      END IF;
    EXCEPTION WHEN unique_violation THEN
      NULL; -- otra pantalla la creó al mismo tiempo
    END;
  END LOOP;

  RETURN QUERY
    SELECT e.id, e.codigo
      FROM public.estaciones_cocina e
     WHERE e.negocio_id = _nid AND e.codigo IN ('cocina', 'bar');
END;
$function$;

REVOKE ALL ON FUNCTION public.obtener_estaciones_kds() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obtener_estaciones_kds() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
