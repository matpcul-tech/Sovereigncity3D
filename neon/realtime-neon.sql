-- Realtime support for the Neon Function (run after schema-neon.sql).
CREATE TABLE IF NOT EXISTS public.sc_presence (
  channel text NOT NULL,
  key text NOT NULL,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel, key)
);
CREATE INDEX IF NOT EXISTS sc_presence_seen_idx ON public.sc_presence (seen_at);
CREATE OR REPLACE FUNCTION public.sc_notify() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE payload jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    payload := jsonb_build_object('t', TG_TABLE_NAME, 'op', TG_OP, 'old', to_jsonb(OLD));
  ELSE
    payload := jsonb_build_object('t', TG_TABLE_NAME, 'op', TG_OP, 'new', to_jsonb(NEW));
  END IF;
  PERFORM pg_notify('sc_changes', payload::text);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sc_notify_trg ON public.plots;
CREATE TRIGGER sc_notify_trg AFTER INSERT OR UPDATE OR DELETE ON public.plots FOR EACH ROW EXECUTE FUNCTION public.sc_notify();
DROP TRIGGER IF EXISTS sc_notify_trg ON public.saves;
CREATE TRIGGER sc_notify_trg AFTER INSERT OR UPDATE OR DELETE ON public.saves FOR EACH ROW EXECUTE FUNCTION public.sc_notify();
DROP TRIGGER IF EXISTS sc_notify_trg ON public.towns;
CREATE TRIGGER sc_notify_trg AFTER INSERT OR UPDATE OR DELETE ON public.towns FOR EACH ROW EXECUTE FUNCTION public.sc_notify();
