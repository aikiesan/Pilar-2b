-- 045: outlines for the Biomass Monitor's Brazil map, with shared borders.
--
-- Filled by backend/scripts/build_monitor_geometry.py from the full-resolution
-- IBGE mesh (municipalities.geometry). It is simplified once with mapshaper,
-- with shared arcs, and rgint and uf are dissolved from that simplified layer.
-- Neighbours then meet on one line at all three levels.
--
-- It lives in public, not in the bbp schema: bbp's geometry load runs
-- DROP/CREATE TABLE and its fixture load runs DROP SCHEMA bbp CASCADE, either
-- of which would drop it. While it is empty, or absent (CI, cp2b_bbp_d),
-- monitor_service.get_geometry falls back to bbp.municipality_geom.

CREATE TABLE IF NOT EXISTS public.monitor_unit_geometry (
    level text NOT NULL CHECK (level IN ('municipality', 'rgint', 'uf')),
    -- municipality: 7-digit IBGE code; rgint: 4-digit cd_rgint; uf: 2-digit cd_uf
    code text NOT NULL,
    -- SIRGAS 2000; the IBGE source is stored as 4326, under a metre apart
    geom geometry(MultiPolygon, 4674) NOT NULL,
    interval_m integer NOT NULL,
    built_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (level, code)
);

COMMENT ON TABLE public.monitor_unit_geometry IS
    'Brazil map outlines with shared borders (mapshaper), built by scripts/build_monitor_geometry.py';

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pilar_reader') THEN
        GRANT SELECT ON public.monitor_unit_geometry TO pilar_reader;
    END IF;
END
$$;
