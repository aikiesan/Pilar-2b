-- Synthetic bbp release for the OGC API Features tests: made-up squares and
-- values, no real municipality. Only the views the service reads.
-- Used by backend/tests/integration/test_ogc_features_db.py (inside a
-- transaction that is rolled back) and by docker-compose.features.yml.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE SCHEMA bbp;

CREATE TABLE bbp.release (
    release_id int PRIMARY KEY, version text, label text, git_commit text,
    year_start int, year_end int, loaded_at timestamptz, is_current boolean
);
INSERT INTO bbp.release VALUES
    (1, '0.1.0', 'SYNTHETIC', 'abc1234', 2022, 2024, '2026-01-01T00:00:00Z', true);

-- 60 squares of 0.5 degree, 10 across and 6 down, from 50 W 20 S.
CREATE TABLE bbp.municipality_geom AS
SELECT 9900000 + i AS geocode,
       ST_Multi(ST_MakeEnvelope(-50 + (i % 10) * 0.5, -20 + (i / 10) * 0.5,
                                -49.5 + (i % 10) * 0.5, -19.5 + (i / 10) * 0.5, 4674)) AS geom
FROM generate_series(0, 59) AS i;

CREATE VIEW bbp.v_municipality_attributes AS
SELECT geocode, 'Município ' || (geocode - 9900000) AS name,
       CASE WHEN geocode < 9900030 THEN 'SP' ELSE 'MG' END AS uf,
       CASE WHEN geocode < 9900030 THEN 35 ELSE 31 END AS cd_uf,
       9901 AS cd_rgint, 'Região' AS nm_rgint
FROM bbp.municipality_geom;

-- Soybean has both sources; first-season maize has no satellite class.
-- 9900001: no declared area. 9900002: both areas and no ratio (not comparable).
CREATE VIEW bbp.v_crop_area AS
SELECT g.geocode, c.crop, y.year,
       CASE WHEN c.crop = 'soybean' THEN 90.0 + (g.geocode - 9900000) END AS a_obs_ha,
       CASE WHEN g.geocode = 9900001 THEN NULL ELSE 100.0 END AS a_dec_ha,
       CASE WHEN g.geocode = 9900001 THEN 'not_available' ELSE 'ok' END AS dec_flag,
       300.0 AS prod_t,
       y.year = 2024 AS dec_preliminary
FROM bbp.municipality_geom g
CROSS JOIN (VALUES ('soybean'), ('corn_1st')) AS c(crop)
CROSS JOIN generate_series(2022, 2024) AS y(year);

CREATE VIEW bbp.v_unit_ratios AS
SELECT 'municipality'::text AS scale, geocode::text AS unit, crop, year, a_obs_ha, a_dec_ha,
       CASE WHEN geocode <> 9900002 THEN a_obs_ha / a_dec_ha END AS ratio
FROM bbp.v_crop_area
WHERE crop = 'soybean';
