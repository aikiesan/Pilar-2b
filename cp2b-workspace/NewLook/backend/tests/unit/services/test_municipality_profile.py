"""Sections of the municipality profile payload (spec section 2).

Absent is null, never 0: an empty section is None, and a municipality created
after 1970 has no history rows before it existed.
"""

import pytest

from app.services import municipality_profile as mp
from ingest.sources.ibge_censo_idade.source import AGE_GROUPS, variable_name
from ingest.sources.mapbiomas_cobertura.source import GROUPS

ITABERA_BASE = {
    "urban_population": 12320,
    "rural_population": 5663,
    "gdp_per_capita": None,
    "gdp_year": None,
    "area_km2": 1100.25,
}
HISTORY = {1970: 14585, 1980: 16399, 1991: 17899, 2000: 18911, 2010: 17858, 2022: 17983}


def _series(history=HISTORY, pyramid=True):
    rows = [
        {
            "source_id": "ibge_censo_historico",
            "variable": "populacao_residente",
            "year": y,
            "value": v,
        }
        for y, v in history.items()
    ]
    if pyramid:
        for i, g in enumerate(AGE_GROUPS):
            rows.append({"source_id": "ibge_censo_idade", "variable": variable_name(g, "h"),
                         "year": 2022, "value": 500 + i})  # fmt: skip
            rows.append({"source_id": "ibge_censo_idade", "variable": variable_name(g, "m"),
                         "year": 2022, "value": 400 + i})  # fmt: skip
    return rows


def test_pyramid_and_land_groups_match_ingest():
    assert mp.PYRAMID_GROUPS == AGE_GROUPS
    assert mp.LAND_GROUPS == GROUPS


def test_people_from_itabera_rows():
    people = mp.shape_people(ITABERA_BASE, _series(), 179.4)
    assert people["population_2022"] == 17983
    assert people["urban"] == 12320 and people["rural"] == 5663
    assert people["history"][0] == {"year": 1970, "pop": 14585}
    assert people["history"][-1] == {"year": 2022, "pop": 17983}
    assert len(people["pyramid"]) == 17
    assert people["pyramid"][0] == {"age": "0-4", "m": 500, "f": 400}
    assert people["pyramid"][-1]["age"] == "80+"
    assert people["density"] == round(17983 / 1100.25, 2)
    assert people["state_density"] == 179
    assert people["gdp_per_capita"] is None


def test_people_gdp_when_present():
    base = dict(ITABERA_BASE, gdp_per_capita=58842.4, gdp_year=2023)
    assert mp.shape_people(base, _series(), None)["gdp_per_capita"] == {
        "value": 58842,
        "year": 2023,
    }


def test_people_nulls_not_zeros():
    base = dict(ITABERA_BASE, urban_population=None, rural_population=None, area_km2=None)
    people = mp.shape_people(base, _series(pyramid=False), None)
    assert people["urban"] is None and people["rural"] is None
    assert people["density"] is None and people["state_density"] is None
    assert people["pyramid"] is None


def test_people_none_without_2022_population():
    assert mp.shape_people(ITABERA_BASE, _series(history={2010: 17858}), 1.0) is None


def test_history_has_no_rows_before_creation():
    people = mp.shape_people(
        ITABERA_BASE, _series(history={2000: 5000, 2010: 9000, 2022: 10000}), 1
    )
    assert [h["year"] for h in people["history"]] == [2000, 2010, 2022]


def _land(rows):
    return [{"year": y, "group_key": g, "area_ha": a} for y, g, a in rows]


def test_land_fills_missing_group_with_zero_only_in_years_with_data():
    land = mp.shape_land(_land([(1985, "pasture", 58142.04), (1985, "soy", 4241.0),
                                (2025, "pasture", 8798.0)]))  # fmt: skip
    assert land["years"] == [1985, 2025]
    assert land["unit"] == "ha"
    assert set(land["series"]) == set(GROUPS)
    assert land["series"]["pasture"] == [58142.0, 8798.0]
    assert land["series"]["soy"] == [4241.0, 0.0]
    assert land["series"]["forest"] == [0.0, 0.0]


def test_land_none_without_rows():
    assert mp.shape_land([]) is None


def test_production_top6_pam_tonnes_desc_excludes_zero_and_duplicates():
    crops = [{"variable": f"pam_c{i}", "year": 2023, "value": v}
             for i, v in enumerate([10, 70, 30, 0, 50, 20, 60, 40])]  # fmt: skip
    crops.append({"variable": "pam_c1", "year": 2023, "value": 70})
    prod = mp.shape_production(crops, [])
    assert [c["t"] for c in prod["crops"]] == [70.0, 60.0, 50.0, 40.0, 30.0, 20.0]
    assert prod["crops"][0] == {"key": "pam_c1", "t": 70.0}
    assert prod["crops_year"] == 2023
    assert prod["herds"] is None


def test_production_herds_latest_year_and_none_when_absent():
    herds = [{"variable": "bovino", "year": 2024, "value": 20700},
             {"variable": "suino_total", "year": 2024, "value": 5125}]  # fmt: skip
    prod = mp.shape_production([], herds)
    assert prod["herds"] == {"bovino": 20700, "suino_total": 5125, "year": 2024}
    assert prod["crops"] == [] and prod["crops_year"] is None
    assert mp.shape_production([], []) is None


@pytest.mark.parametrize("loader", ["load_land", "load_production"])
def test_loaders_return_none_on_empty_tables(loader):
    class Cur:
        def execute(self, sql, params=None):
            pass

        def fetchall(self):
            return []

        def fetchone(self):
            return None

    assert getattr(mp, loader)(Cur(), "3521705") is None


# ---------- map ----------

from app.services.profile_map import Proj  # noqa: E402


def _poly(code, name, uf, x, y, area=1.0):
    return {"ibge_code": code, "municipality_name": name, "uf": uf, "area": area,
            "d": f"M{x} {y}Z", "lx": x, "ly": y}  # fmt: skip


SELF_ROW = {"ibge_code": "3523206", "municipality_name": "Itararé", "uf": "SP",
            "centroid_lng": -49.0, "centroid_lat": -24.0}  # fmt: skip
PROJ = Proj.fit(-50, -25, -48, -23, 760, 560)


def _map(polys, neighbours, states=(), seat=None):
    return mp.shape_map(PROJ, SELF_ROW, polys, set(neighbours), list(states), seat,
                        lambda code: code.startswith(("35", "31")))  # fmt: skip


def test_map_splits_self_neighbours_others():
    polys = [
        _poly("3523206", "Itararé", "SP", 380, 280),
        _poly("4126306", "Sengés", "PR", 300, 200),
        _poly("3521705", "Itaberá", "SP", 450, 250),
        _poly("3500000", "Far", "SP", 150, 150),
    ]
    m = _map(polys, {"4126306", "3521705"})
    assert m["viewbox"] == "0 0 760 560"
    assert m["self"] == {"ibge_code": "3523206", "name": "Itararé", "d": "M380 280Z"}
    nb = {n["ibge_code"]: n for n in m["neighbours"]}
    assert nb["4126306"]["in_scope"] is False and nb["4126306"]["uf"] == "PR"
    assert nb["3521705"]["in_scope"] is True
    assert [o["ibge_code"] for o in m["others"]] == ["3500000"]
    texts = {lb["text"] for lb in m["labels"]}
    assert {"Itararé", "Sengés (PR)", "Itaberá"} <= texts
    assert m["points"]["self"] == [380.0, 280.0]
    assert m["scale"]["km"] in (5, 10, 20, 50, 100)


def test_map_states_only_when_frame_spans_more_than_one_uf():
    polys = [_poly("3523206", "Itararé", "SP", 380, 280)]
    assert _map(polys, set(), states=[{"uf": "PR", "d": "M0 0L1 1"}])["states"] == [
        {"uf": "PR", "d": "M0 0L1 1"}
    ]
    assert _map(polys, set())["states"] == []


def test_map_nearest_city_point_inside_viewport_or_none():
    polys = [_poly("3523206", "Itararé", "SP", 380, 280)]
    assert _map(polys, set(), seat=(-49.0, -24.0))["points"]["nearest_city"] == [380.0, 280.0]
    assert _map(polys, set(), seat=(-40.0, -24.0))["points"]["nearest_city"] is None
    assert _map(polys, set())["points"]["nearest_city"] is None


def test_map_city_label_comes_from_the_reference_city():
    polys = [
        dict(_poly("3523206", "Itararé", "SP", 380, 280), bw=200, top=200, bottom=360),
        _poly("3521705", "Itaberá", "SP", 450, 250),
    ]
    near = {"ibge_code": "3521705", "name": "Itaberá", "km": 48.2}
    m = mp.shape_map(PROJ, SELF_ROW, polys, {"3521705"}, [], (-48.9, -23.9),
                     lambda c: True, nearest_city=near)  # fmt: skip
    kinds = {lb["kind"]: lb["text"] for lb in m["labels"]}
    assert kinds["city"] == "Itaberá · 48 km"
    assert "neighbour" not in kinds
    assert kinds["self"] == "Itararé"


def test_production_counts_coffee_once_not_its_varieties_again():
    # PAM serves coffee as a total and by variety (Patrocínio, MG: 105,109 t twice).
    crops = [{"variable": v, "year": 2023, "value": t} for v, t in [
        ("pam_soja_em_grao", 152100), ("pam_cafe_em_grao_total", 105109),
        ("pam_cafe_em_grao_arabica", 105109), ("pam_cafe_em_grao_canephora", 900),
        ("pam_milho_em_grao", 88500),
    ]]  # fmt: skip
    keys = [c["key"] for c in mp.shape_production(crops, [])["crops"]]
    assert keys == ["pam_soja_em_grao", "pam_cafe_em_grao_total", "pam_milho_em_grao"]
