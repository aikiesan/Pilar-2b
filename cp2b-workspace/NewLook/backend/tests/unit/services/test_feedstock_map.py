"""Feedstock map (PPM herds and aquaculture, SNIS urban): rules, no database."""

import statistics

import pytest

from app.services import feedstock_map as fm
from app.services.feedstock_map import FeedstockError

YEARS = [
    {"year": 2022, "preliminary": False},
    {"year": 2023, "preliminary": False},
    {"year": 2024, "preliminary": True},
]
CODES = [f"35{n:05d}" for n in range(1, 9)]  # 8 municipalities


def _rows(values, unit="head"):
    return [{"ibge_code": c, "value": v, "unit": unit} for c, v in values.items()]


@pytest.fixture
def db(monkeypatch):
    """The three reads the service makes, scripted per test."""
    state = {
        "years": YEARS,
        "rows": _rows({CODES[0]: 10.0, CODES[1]: 0.0}),
        "codes": CODES,
        "asked": [],
    }

    def rows(cur, source, variable, year):
        state["asked"].append((source, variable, year))
        return state["rows"]

    monkeypatch.setattr(fm, "_years", lambda cur, source, variable: state["years"])
    monkeypatch.setattr(fm, "_rows", rows)
    monkeypatch.setattr(fm, "_codes", lambda cur: state["codes"])
    return state


def test_whitelist_is_exactly_the_spec():
    assert {v: s for v, s in fm.VARIABLES.items()} == {
        "bovino": "ibge_ppm",
        "bubalino": "ibge_ppm",
        "caprino": "ibge_ppm",
        "ovino": "ibge_ppm",
        "equino": "ibge_ppm",
        "suino_total": "ibge_ppm",
        "galinaceos_total": "ibge_ppm",
        "codornas": "ibge_ppm",
        "aquicultura_peixes": "ibge_ppm",
        "aquicultura_camarao": "ibge_ppm",
        "aquicultura_moluscos": "ibge_ppm",
        "esgoto_coletado": "snis",
        "esgoto_tratado": "snis",
        "rdo_rpu_coletado": "snis",
    }


@pytest.mark.parametrize(
    "variable",
    [None, "", "leite", "suino_matrizes", "galinaceos_galinhas", "populacao_total", "x' OR 1=1"],
)
def test_variable_outside_whitelist_is_bad_param_before_any_read(variable):
    # cur=None and nothing patched: touching the database would raise instead.
    with pytest.raises(FeedstockError) as e:
        fm.get_feedstock_map(None, variable, None)
    assert (e.value.status, e.value.code) == (400, "bad_param")


@pytest.mark.parametrize("year", ["last", "2024.5", "20 24"])
def test_year_that_is_not_a_year_is_bad_param_before_any_read(year):
    with pytest.raises(FeedstockError) as e:
        fm.get_feedstock_map(None, "bovino", year)
    assert (e.value.status, e.value.code) == (400, "bad_param")


def test_year_the_table_does_not_hold_is_bad_param(db):
    with pytest.raises(FeedstockError) as e:
        fm.get_feedstock_map(None, "bovino", "2007")
    assert (e.value.status, e.value.code) == (400, "bad_param")
    assert db["asked"] == []


def test_variable_with_no_rows_is_not_in_release(db):
    db["years"] = []
    with pytest.raises(FeedstockError) as e:
        fm.get_feedstock_map(None, "codornas", None)
    assert (e.value.status, e.value.code) == (404, "not_in_release")


def test_default_year_is_the_last_final_year(db):
    out = fm.get_feedstock_map(None, "bovino", None)
    assert out["year"] == 2023
    assert out["preliminary"] is False
    assert db["asked"] == [("ibge_ppm", "bovino", 2023)]


def test_default_year_falls_back_to_a_preliminary_one_when_all_are(db):
    db["years"] = [{"year": 2024, "preliminary": True}]
    out = fm.get_feedstock_map(None, "bovino", None)
    assert (out["year"], out["preliminary"]) == (2024, True)


def test_a_preliminary_year_can_be_asked_for_and_says_so(db):
    out = fm.get_feedstock_map(None, "bovino", "2024")
    assert (out["year"], out["preliminary"]) == (2024, True)


def test_years_lists_what_the_table_holds(db):
    assert fm.get_feedstock_map(None, "bovino", None)["years"] == [2022, 2023, 2024]


def test_zero_stays_zero_and_no_row_is_null_for_every_municipality(db):
    out = fm.get_feedstock_map(None, "bovino", None)
    assert list(out["values"]) == CODES
    assert out["values"][CODES[0]] == 10.0
    assert out["values"][CODES[1]] == 0.0
    assert all(out["values"][c] is None for c in CODES[2:])


def test_values_pass_through_unconverted(db):
    db["rows"] = _rows({CODES[0]: 1234.5678}, unit="mil_m3")
    out = fm.get_feedstock_map(None, "esgoto_tratado", None)
    assert out["values"][CODES[0]] == 1234.5678
    assert out["unit"] == "mil_m3"


def test_counts_positive_values_only(db):
    out = fm.get_feedstock_map(None, "bovino", None)
    assert out["counts"] == {"with_value": 1, "total": len(CODES)}


def test_breaks_are_cut_on_positive_values_only(db):
    positive = {c: float(i + 1) * 10 for i, c in enumerate(CODES[:6])}
    db["rows"] = _rows({**positive, CODES[6]: 0.0})
    out = fm.get_feedstock_map(None, "bovino", None)
    expected = statistics.quantiles(sorted(positive.values()), n=5, method="inclusive")
    assert out["breaks"] == expected
    assert (out["classing"], out["breaks_source"]) == ("quantile", "api_interim")


def test_breaks_are_null_below_five_positive_values(db):
    db["rows"] = _rows({c: 0.0 for c in CODES[:4]} | {CODES[4]: 3.0})
    assert fm.get_feedstock_map(None, "bovino", None)["breaks"] is None


@pytest.mark.parametrize(
    "variable,source,label",
    [
        ("bovino", "ibge_ppm", "IBGE PPM"),
        ("aquicultura_camarao", "ibge_ppm", "IBGE PPM"),
        ("rdo_rpu_coletado", "snis", "SNIS"),
    ],
)
def test_source_and_label_follow_the_variable(db, variable, source, label):
    out = fm.get_feedstock_map(None, variable, None)
    assert (out["variable"], out["source"], out["source_label"]) == (variable, source, label)
    assert db["asked"][0][:2] == (source, variable)


def test_shape_mirrors_the_monitor_map(db):
    out = fm.get_feedstock_map(None, "bovino", None)
    assert set(out) == {
        "variable",
        "source",
        "source_label",
        "year",
        "years",
        "level",
        "unit",
        "rule",
        "spatial_unit",
        "preliminary",
        "values",
        "counts",
        "breaks",
        "classing",
        "breaks_source",
    }
    assert (out["level"], out["spatial_unit"], out["rule"]) == (
        "municipality",
        "municipality",
        "as_reported",
    )


def test_mixed_units_in_one_slice_refuse_to_answer(db):
    db["rows"] = _rows({CODES[0]: 1.0}, unit="head") + _rows({CODES[1]: 2.0}, unit="kg")
    with pytest.raises(FeedstockError) as e:
        fm.get_feedstock_map(None, "bovino", None)
    assert (e.value.status, e.value.code) == (500, "mixed_units")
