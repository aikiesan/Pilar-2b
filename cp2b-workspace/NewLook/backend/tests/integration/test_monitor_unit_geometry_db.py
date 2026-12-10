"""The Brazil map's built outlines (migration 045) share their borders.

Read-only. Skipped without TEST_DATABASE_URL, or while public.monitor_unit_geometry
is absent or empty (cp2b_bbp_d, CI): run it against the database the build
script filled, for example cp2b_maps, by path:

    pytest tests/integration/test_monitor_unit_geometry_db.py
"""

import pytest

pytestmark = pytest.mark.database

SAO_PAULO, SAO_BERNARDO = "3550308", "3548708"


@pytest.fixture
def cur(db_connection):
    c = db_connection.cursor()
    c.execute("SELECT to_regclass('public.monitor_unit_geometry')")
    if c.fetchone()[0] is None:
        pytest.skip("monitor_unit_geometry absent: apply migration 045")
    c.execute("SELECT count(*) FROM public.monitor_unit_geometry")
    if c.fetchone()[0] == 0:
        pytest.skip("monitor_unit_geometry empty: run scripts/build_monitor_geometry.py")
    yield c
    c.close()


@pytest.mark.parametrize(
    "level,count,props",
    [
        ("municipality", 5571, {"level", "code", "name", "uf", "rgint"}),
        ("rgint", 133, {"level", "code", "name", "uf"}),
        ("uf", 27, {"level", "code", "cd_uf"}),
    ],
)
def test_get_geometry_serves_the_built_outlines(db_connection, cur, level, count, props):
    # The real route path: the release's attributes joined to the built table, as the API
    # serves it. Needs a bbp release in the database (cp2b_maps has one).
    from psycopg2.extras import RealDictCursor

    from app.services import monitor_service as svc

    with db_connection.cursor(cursor_factory=RealDictCursor) as dict_cur:
        dict_cur.execute("SELECT to_regclass('bbp.release') AS r")
        if dict_cur.fetchone()["r"] is None:
            pytest.skip("no bbp release in this database")
        seen = []
        real_execute = dict_cur.execute

        def spy(sql, params=None):
            seen.append(sql)
            return real_execute(sql, params)

        dict_cur.execute = spy
        body = svc.get_geometry(dict_cur, None, level)
    assert any("public.monitor_unit_geometry m" in sql for sql in seen)
    assert body["crs"] == "EPSG:4674" and body["level"] == level
    features = body["features"]
    assert len(features) == count
    assert all(f["id"] == f["properties"]["code"] for f in features)
    assert all(set(f["properties"]) == props for f in features)
    assert all(f["geometry"]["type"] == "MultiPolygon" for f in features)


def test_every_municipality_is_built(cur):
    cur.execute(
        "SELECT level, count(*), count(*) FILTER (WHERE ST_IsEmpty(geom) OR NOT ST_IsValid(geom)) "
        "FROM public.monitor_unit_geometry GROUP BY level"
    )
    counts = {level: (n, bad) for level, n, bad in cur.fetchall()}
    assert counts["municipality"] == (5571, 0)
    assert counts["rgint"] == (133, 0)
    assert counts["uf"] == (27, 0)


def test_every_outline_stays_valid_as_served(cur):
    # The API serves ST_AsGeoJSON(geom, 3). Rounding a 700 m outline to 3 decimals could
    # collapse a ring (a Guanabara Bay island) or make one touch itself: Leaflet draws it,
    # QGIS, Shapely and PostGIS clients reject it. The build snaps to that grid first.
    cur.execute(
        "SELECT level, code FROM public.monitor_unit_geometry "
        "WHERE NOT ST_IsValid(ST_GeomFromGeoJSON(ST_AsGeoJSON(geom, 3))) ORDER BY 1, 2"
    )
    assert cur.fetchall() == []


def test_neighbours_share_their_border(cur):
    cur.execute(
        """
        SELECT ST_Length(ST_Intersection(ST_Boundary(a.geom), ST_Boundary(b.geom))::geography),
               ST_Area(ST_Intersection(a.geom, b.geom)::geography)
        FROM public.monitor_unit_geometry a, public.monitor_unit_geometry b
        WHERE a.level = 'municipality' AND a.code = %s
          AND b.level = 'municipality' AND b.code = %s
        """,
        (SAO_PAULO, SAO_BERNARDO),
    )
    shared_m, overlap_m2 = cur.fetchone()
    # One border, drawn once: a long common line and no overlap (per-feature
    # simplification left a sliver of gap or overlap instead).
    assert shared_m > 1000
    assert overlap_m2 < 1


def test_states_are_the_union_of_their_municipalities(cur):
    # Every state, not only SP and MG: the outlines repaired after snapping (one in each of
    # several states) must not open a gap or an overlap against the state built around them.
    cur.execute("""
        SELECT s.code, ST_Area(ST_SymDifference(s.geom, u.geom)) / ST_Area(s.geom)
        FROM public.monitor_unit_geometry s
        JOIN (SELECT left(code, 2) AS cd_uf, ST_Union(geom) AS geom
              FROM public.monitor_unit_geometry WHERE level = 'municipality'
              GROUP BY 1) u ON u.cd_uf = s.code
        WHERE s.level = 'uf'
        """)
    ratios = dict(cur.fetchall())
    assert len(ratios) == 27
    assert {uf: r for uf, r in ratios.items() if r >= 1e-6} == {}
