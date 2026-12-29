"""OGC API Features against real SQL, on the synthetic release of tests/ogc.

The seed is loaded inside the test's transaction and rolled back, so any
PostGIS database will do. Skipped where TEST_DATABASE_URL already has a bbp
schema: that one is not ours to replace.
"""

from pathlib import Path

import pytest
from psycopg2.extras import RealDictCursor

from app.services import ogc_features as ogc
from app.services.monitor_service import resolve_release

pytestmark = pytest.mark.database

SEED = Path(__file__).resolve().parents[3] / "tests/ogc/fixtures/seed_bbp_features.sql"


@pytest.fixture
def cur(db_connection):
    c = db_connection.cursor(cursor_factory=RealDictCursor)
    c.execute("SELECT to_regnamespace('bbp') AS s")
    if c.fetchone()["s"]:
        c.close()
        pytest.skip("TEST_DATABASE_URL already has a bbp schema")
    c.execute(SEED.read_text(encoding="utf-8"))
    ogc.clear_summary()
    yield c
    ogc.clear_summary()
    c.close()
    db_connection.rollback()


def _items(cur, crop="soybean", **query):
    q = ogc.parse_items_query({k: str(v) for k, v in query.items()})
    return ogc.get_items(cur, resolve_release(cur, None), crop, q)


def test_summary_has_crops_years_and_extent(cur):
    s = ogc.summary(cur, resolve_release(cur, None))
    assert s["crops"] == {"soybean": [2022, 2024], "corn_1st": [2022, 2024]}
    assert s["bbox"] == [-50.0, -20.0, -45.0, -17.0]


def test_both_areas_and_the_served_ratio(cur):
    features, matched = _items(cur, year=2023, limit=1000)
    assert matched == len(features) == 60
    by_id = {f["id"]: f for f in features}
    p = by_id["9900010-2023"]["properties"]
    assert (p["area_satellite_ha"], p["area_ibge_ha"], p["ratio_satellite_to_ibge"]) == (
        100,
        100,
        1,
    )
    assert (p["municipality_code"], p["uf"], p["crop"], p["year"]) == (
        "9900010",
        "SP",
        "soybean",
        2023,
    )
    assert p["area_ibge_preliminary"] is False


def test_missing_values_stay_null_and_no_ratio_is_made_up(cur):
    by_id = {f["id"]: f["properties"] for f in _items(cur, year=2024, limit=1000)[0]}
    assert by_id["9900001-2024"]["area_ibge_ha"] is None
    assert by_id["9900001-2024"]["area_ibge_flag"] == "not_available"
    assert by_id["9900003-2024"]["area_ibge_flag"] == "ok"
    both = by_id["9900002-2024"]
    assert both["area_satellite_ha"] and both["area_ibge_ha"]
    assert both["ratio_satellite_to_ibge"] is None
    assert both["area_ibge_preliminary"] is True


def test_a_crop_the_satellite_does_not_map(cur):
    features, _ = _items(cur, "corn_1st", year=2024)
    assert {f["properties"]["area_satellite_ha"] for f in features} == {None}
    assert {f["properties"]["ratio_satellite_to_ibge"] for f in features} == {None}


def test_pages_cover_everything_once(cur):
    ids = []
    for offset in range(0, 180, 50):
        page, matched = _items(cur, limit=50, offset=offset)
        assert matched == 180
        ids += [f["id"] for f in page]
    assert len(ids) == len(set(ids)) == 180


@pytest.mark.parametrize(
    "query,count",
    [
        ({"bbox": "-49.9,-19.9,-49.8,-19.8"}, 3),  # inside one square, three years
        ({"bbox": "-49.9,-19.9,0,-49.8,-19.8,10"}, 3),
        ({"bbox": "10,10,11,11"}, 0),
        ({"bbox": "170,-20,-49.9,-19.9"}, 3),  # crosses the antimeridian
        ({"uf": "MG", "year": 2022}, 30),
        ({"datetime": "2023-06-01T00:00:00Z"}, 60),
        ({"datetime": "2023-01-01T00:00:00Z/.."}, 120),
        ({"datetime": "../2022-12-31T00:00:00Z"}, 60),
        ({"datetime": "2030-01-01T00:00:00Z/2031-01-01T00:00:00Z"}, 0),
        ({"datetime": "2023-01-01T00:00:00Z/..", "year": 2022}, 0),
    ],
)
def test_filters(cur, query, count):
    features, matched = _items(cur, limit=1000, **query)
    assert matched == len(features) == count


def test_one_feature_is_the_same_as_in_the_list(cur):
    rel = resolve_release(cur, None)
    listed = _items(cur, year=2024, limit=1)[0][0]
    assert ogc.get_item(cur, rel, "soybean", listed["id"]) == listed
    for missing in ("9900000-1999", "1234567-2024", "abc", "9900000", "9" * 40 + "-2024"):
        assert ogc.get_item(cur, rel, "soybean", missing) is None


def test_geometry_is_lon_lat_and_counterclockwise(cur):
    geometry = _items(cur, year=2024, limit=1)[0][0]["geometry"]
    assert geometry["type"] == "Polygon"
    ring = geometry["coordinates"][0]
    assert all(-50 <= x <= -45 and -20 <= y <= -17 for x, y in ring)
    assert sum((b[0] - a[0]) * (b[1] + a[1]) for a, b in zip(ring, ring[1:])) < 0


# The seed's views read the table too, and follow it to its new name.
NO_TABLE = "ALTER TABLE bbp.municipality_geom RENAME TO kept_for_the_views"
NO_ROWS = f"{NO_TABLE}; CREATE TABLE bbp.municipality_geom (geocode int, geom geometry)"
BUILT = """
    CREATE TABLE public.monitor_unit_geometry
        (level text, code text, geom geometry(MultiPolygon, 4674), interval_m int);
    INSERT INTO public.monitor_unit_geometry
        SELECT 'municipality', geocode::text, ST_Multi(geom), 0 FROM bbp.municipality_geom;
"""


@pytest.mark.parametrize("gone", [NO_TABLE, NO_ROWS])
def test_a_release_loaded_without_geometry_uses_the_built_outlines(cur, gone):
    cur.execute("SELECT to_regclass('public.monitor_unit_geometry') AS t")
    if cur.fetchone()["t"]:
        cur.execute("DROP TABLE public.monitor_unit_geometry CASCADE")
    cur.execute(BUILT)
    cur.execute(gone)
    assert ogc.summary(cur, resolve_release(cur, None))["bbox"] == [-50.0, -20.0, -45.0, -17.0]
    assert _items(cur, limit=1)[0][0]["geometry"]
    assert _items(cur, bbox="-49.9,-19.9,-49.8,-19.8")[1] == 3


@pytest.mark.parametrize("gone", [NO_TABLE, NO_ROWS])
def test_without_any_outline_the_values_are_still_served(cur, gone):
    cur.execute("DROP TABLE IF EXISTS public.monitor_unit_geometry CASCADE")
    cur.execute(gone)
    assert ogc.summary(cur, resolve_release(cur, None))["bbox"] is None
    feature = _items(cur, year=2023, limit=1)[0][0]
    assert feature["geometry"] is None and feature["properties"]["area_ibge_ha"] is not None


def test_no_rows_ask_for_no_ratios(cur):
    class Seen:
        ran: list = []

        def execute(self, sql, params=None):
            self.ran.append(sql)
            cur.execute(sql, params)

        def __getattr__(self, name):
            return getattr(cur, name)

    assert ogc.get_item(Seen(), resolve_release(cur, None), "soybean", "1234567-2024") is None
    assert not any("ratio " in sql for sql in Seen.ran)


def test_a_release_without_sidra_flags_serves_a_null_flag(cur):
    cur.execute("ALTER VIEW bbp.v_crop_area RENAME COLUMN dec_flag TO not_a_flag")
    features, _ = _items(cur, year=2024)
    assert {f["properties"]["area_ibge_flag"] for f in features} == {None}
