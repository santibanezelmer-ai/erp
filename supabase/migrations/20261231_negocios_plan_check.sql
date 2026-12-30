-- negocios.plan solo admitía free, paid y blocked, pero el super admin, Mercado Pago y la
-- promoción de reactivación guardan el plan real (basico, pro o enterprise).
-- Solo amplía los valores permitidos: no modifica ningún dato.
ALTER TABLE public.negocios
  DROP CONSTRAINT IF EXISTS negocios_plan_check,
  ADD CONSTRAINT negocios_plan_check
    CHECK (plan IN ('free', 'paid', 'blocked', 'basico', 'pro', 'enterprise'));
