-- Schema backup of Supabase project sovereign-city3d (wkxzxnobtapwqskjredh), exported 2026-12-20T06:41:06.091Z via read-only catalog queries.
-- Roles anon/authenticated/service_role and auth/storage schemas are provided by Supabase; on plain Postgres create those roles or adapt policies.

CREATE TABLE IF NOT EXISTS public.fame (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  town_id uuid,
  founder_name text NOT NULL,
  biz_name text NOT NULL,
  industry text NOT NULL,
  day_achieved integer NOT NULL,
  created_at timestamp with time zone DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.plots (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  town_id uuid NOT NULL,
  plot_index integer NOT NULL,
  founder_name text NOT NULL,
  biz_name text NOT NULL,
  industry text NOT NULL,
  talent text NOT NULL,
  created_at timestamp with time zone DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.saves (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  town_code text NOT NULL,
  founder_name text NOT NULL,
  data jsonb NOT NULL,
  updated_at timestamp with time zone DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.towns (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  name text,
  created_at timestamp with time zone DEFAULT now(),
  daily_challenge text
);
ALTER TABLE ONLY towns ADD CONSTRAINT towns_code_key UNIQUE (code);
ALTER TABLE ONLY towns ADD CONSTRAINT towns_pkey PRIMARY KEY (id);
ALTER TABLE ONLY plots ADD CONSTRAINT plots_pkey PRIMARY KEY (id);
ALTER TABLE ONLY plots ADD CONSTRAINT plots_town_id_plot_index_key UNIQUE (town_id, plot_index);
ALTER TABLE ONLY fame ADD CONSTRAINT fame_pkey PRIMARY KEY (id);
ALTER TABLE ONLY saves ADD CONSTRAINT saves_pkey PRIMARY KEY (id);
ALTER TABLE ONLY saves ADD CONSTRAINT saves_town_code_founder_name_key UNIQUE (town_code, founder_name);
ALTER TABLE ONLY plots ADD CONSTRAINT plots_town_id_fkey FOREIGN KEY (town_id) REFERENCES towns(id);
ALTER TABLE ONLY fame ADD CONSTRAINT fame_town_id_fkey FOREIGN KEY (town_id) REFERENCES towns(id);
ALTER TABLE public.fame ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.towns ENABLE ROW LEVEL SECURITY;
CREATE POLICY anon_all ON public.fame AS PERMISSIVE FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY anon_all ON public.plots AS PERMISSIVE FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY anon_all ON public.saves AS PERMISSIVE FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY anon_all ON public.towns AS PERMISSIVE FOR ALL TO anon USING (true) WITH CHECK (true);