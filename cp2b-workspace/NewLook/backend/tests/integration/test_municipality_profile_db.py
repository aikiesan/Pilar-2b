"""The municipality profile against a real database with the PR 1 loads.

Skipped without TEST_DATABASE_URL. Values checked against the local Docker load
of 28/11/2026, which matches the approved Itaberá mock.
"""

import pytest
from psycopg2.extras import RealDictCursor

from app.services import municipality_profile as mp

pytestmark = pytest.mark.database


@pytest.fixture
def cur(db_connection):
    c = db_connection.cursor(cursor_factory=RealDictCursor)
    yield c
    c.close()
    db_connection.rollback()


def test_itabera_people_land_production(cur):
    people = mp.load_people(cur, "3521705", "SP")
    assert people["population_2022"] == 17983
    assert people["urban"] == 12320 and people["rural"] == 5663
    assert [h["pop"] for h in people["history"]] == [14585, 16399, 17899, 18911, 17858, 17983]
    assert sum(p["m"] + p["f"] for p in people["pyramid"]) == 17983
    assert 150 < people["state_density"] < 200  # SP, census 2022: ~179 inhab/km²

    land = mp.load_land(cur, "3521705")
    assert land["years"][0] == 1985 and land["years"][-1] == 2025
    assert len(land["years"]) == 41
    assert round(land["series"]["soy"][-1]) == 57547
    assert round(land["series"]["pasture"][0]) == 58142

    prod = mp.load_production(cur, "3521705")
    assert prod["crops"][0] == {"key": "pam_soja_em_grao", "t": 163463.0}
    assert all(c["key"].startswith("pam_") for c in prod["crops"])
    assert len(prod["crops"]) == 6
    assert prod["herds"]["bovino"] > 0 and prod["herds"]["year"] >= 2023


def test_mg_municipality_has_all_sections(cur):
    code = "3170206"  # Uberlândia
    people = mp.load_people(cur, code, "MG")
    assert people["population_2022"] > 700_000
    assert 25 < people["state_density"] < 45  # MG, census 2022: ~35 inhab/km²
    assert mp.load_land(cur, code)["series"]["urban"][-1] > 0
    assert mp.load_production(cur, code)["crops"]


def test_ilha_comprida_history_starts_2000(cur):
    people = mp.load_people(cur, "3520426", "SP")
    assert [h["year"] for h in people["history"]] == [2000, 2010, 2022]
    assert all(h["pop"] > 0 for h in people["history"])


def test_unknown_code_has_no_sections(cur):
    assert mp.load_people(cur, "9999999", "SP") is None
    assert mp.load_land(cur, "9999999") is None
    assert mp.load_production(cur, "9999999") is None


# ---------- place ----------

import json  # noqa: E402
import time  # noqa: E402

from app.api.v1.endpoints.municipalities import _is_enabled_map_ibge_code  # noqa: E402


def _self_row(cur, code):
    cur.execute(mp._ROW_BY_CODE_SQL, (code,))
    return dict(cur.fetchone())


def _place(cur, code):
    return mp.load_place(cur, _self_row(cur, code), _is_enabled_map_ibge_code)


def test_itabera_place(cur):
    place = _place(cur, "3521705")
    assert place["nearest_city"]["name"] == "Itapeva"
    assert 20 < place["nearest_city"]["km"] < 35
    assert place["capital"]["name"] == "São Paulo"
    # Centroid to centroid: 246 km; the mock measured to the city centre (257.9 km).
    # The São Paulo municipality centroid sits ~15 km south of the centre.
    assert place["capital"]["km"] == pytest.approx(246.1, abs=1)
    names = {n["name"] for n in place["map"]["neighbours"]}
    assert {"Itapeva", "Itaí", "Riversul", "Itararé", "Coronel Macedo", "Itaporanga"} <= names
    assert place["map"]["self"]["d"].startswith("M")
    assert place["map"]["points"]["nearest_city"] is not None
    assert place["inset"]["state"] and place["inset"]["self"] and place["inset"]["region"]
    x, y = place["inset"]["self_point"]
    assert 0 <= x <= 220 and 0 <= y <= 150


def test_itarare_has_out_of_scope_parana_neighbour(cur):
    m = _place(cur, "3523206")["map"]
    nb = {n["ibge_code"]: n for n in m["neighbours"]}
    assert nb["4126306"]["uf"] == "PR" and nb["4126306"]["in_scope"] is False
    assert "Sengés (PR)" in {lb["text"] for lb in m["labels"]}
    assert [s["uf"] for s in m["states"]] == ["PR"]


@pytest.mark.parametrize("code", ["3521705", "3136306", "3548807", "3170206", "3106200", "5300108"])
def test_map_payload_under_60_kb_and_fast(cur, code):
    _place(cur, code)  # warm the per-UF inset cache
    t0 = time.perf_counter()
    place = _place(cur, code)
    elapsed = time.perf_counter() - t0
    size = len(json.dumps(place["map"]))
    assert size < 60_000, size
    assert elapsed < 3.0, elapsed
    for lb in place["map"]["labels"]:
        assert 0 <= lb["x"] <= 760 and 0 <= lb["y"] <= 560, lb


def test_sao_paulo_capital_none_and_reference_none(cur):
    place = _place(cur, "3550308")
    assert place["capital"] is None
    assert place["nearest_city"] is None
    assert place["inset"]["capital_point"] is None


def test_sorocaba_has_no_reference_and_itapeva_points_to_sorocaba(cur):
    assert _place(cur, "3552205")["nearest_city"] is None
    assert _place(cur, "3522406")["nearest_city"]["name"] == "Sorocaba"


@pytest.mark.parametrize("code, uf", [("3521705", "SP"), ("3170206", "MG")])
def test_inset_state_outline_has_no_sliver_holes(cur, code, uf):
    # Gaps between municipal outlines must not come out as holes in the state:
    # SP is the mainland plus a few islands, MG one piece.
    mp._INSET_CACHE.pop(uf, None)
    state = _place(cur, code)["inset"]["state"]
    assert state.count("M") < 40, state.count("M")


def test_every_region_name_resolves_to_a_seat(cur):
    from app.services.profile_place import find_seat

    cur.execute(mp._REGION_ROWS_SQL.replace("WHERE intermediate_region_code = %s", ""))
    rows = [dict(r) for r in cur.fetchall()]
    missing = []
    for level in ("immediate", "intermediate"):
        groups: dict = {}
        for r in rows:
            groups.setdefault((r[f"{level}_region_code"], r[f"{level}_region"]), []).append(r)
        for (code, name), members in groups.items():
            if members[0]["uf"] != "DF" and find_seat(name, members) is None:
                missing.append((level, code, name))
    assert missing == []
