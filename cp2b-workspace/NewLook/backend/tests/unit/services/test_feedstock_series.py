"""Feedstock years (totals by scope): rules, no database."""

import pytest

from app.services import feedstock_map as fm
from app.services.feedstock_map import FeedstockError

YEARS = [
    {"year": 2022, "preliminary": False},
    {"year": 2023, "preliminary": False},
    {"year": 2024, "preliminary": True},
]


@pytest.fixture
def db(monkeypatch):
    state = {
        "years": YEARS,
        "sums": [
            {"year": 2022, "value": 30.0, "with_value": 2, "reported": 3, "units": ["head"]},
            {"year": 2024, "value": 0.0, "with_value": 0, "reported": 1, "units": ["head"]},
        ],
        "asked": [],
    }

    def sums(cur, source, variable, prefix):
        state["asked"].append((source, variable, prefix))
        return state["sums"]

    monkeypatch.setattr(fm, "_years", lambda cur, source, variable: state["years"])
    monkeypatch.setattr(fm, "_sums", sums)
    monkeypatch.setattr(fm, "_exists", lambda cur, code: code in ("3509502", "3106200"))
    return state


def test_every_year_of_the_table_has_a_point_and_a_missing_one_is_null(db):
    out = fm.get_feedstock_series(None, "bovino", "uf", "SP")
    assert out["points"] == [
        {"year": 2022, "value": 30.0, "with_value": 2, "reported": 3, "preliminary": False},
        {"year": 2023, "value": None, "with_value": 0, "reported": 0, "preliminary": False},
        {"year": 2024, "value": 0.0, "with_value": 0, "reported": 1, "preliminary": True},
    ]


@pytest.mark.parametrize(
    ("level", "code", "prefix", "aggregation"),
    [
        ("brazil", "BR", "", "sum_of_municipal"),
        ("uf", "SP", "35", "sum_of_municipal"),
        ("uf", "mg", "31", "sum_of_municipal"),
        ("municipality", "3509502", "3509502", "none"),
    ],
)
def test_the_scope_is_a_prefix_of_the_municipal_code(db, level, code, prefix, aggregation):
    out = fm.get_feedstock_series(None, "bovino", level, code)
    assert db["asked"] == [("ibge_ppm", "bovino", prefix)]
    assert (out["level"], out["code"], out["aggregation"]) == (level, code.upper(), aggregation)
    assert (out["variable"], out["source"], out["unit"]) == ("bovino", "ibge_ppm", "head")


@pytest.mark.parametrize(
    ("variable", "level", "code"),
    [
        ("leite", "uf", "SP"),
        (None, "uf", "SP"),
        ("bovino", "rgint", "3501"),
        ("bovino", None, "SP"),
        ("bovino", "uf", "XX"),
        ("bovino", "uf", None),
        ("bovino", "brazil", "SP"),
        ("bovino", "municipality", "35%"),
        ("bovino", "municipality", "350950"),
    ],
)
def test_a_bad_parameter_is_said_before_any_read(variable, level, code):
    with pytest.raises(FeedstockError) as e:
        fm.get_feedstock_series(None, variable, level, code)
    assert (e.value.status, e.value.code) == (400, "bad_param")


def test_a_municipality_that_does_not_exist_is_unknown_area(db):
    with pytest.raises(FeedstockError) as e:
        fm.get_feedstock_series(None, "bovino", "municipality", "3599999")
    assert (e.value.status, e.value.code) == (404, "unknown_area")


def test_years_in_two_units_are_refused_not_converted(db):
    db["sums"][1]["units"] = ["t"]
    with pytest.raises(FeedstockError) as e:
        fm.get_feedstock_series(None, "bovino", "uf", "SP")
    assert (e.value.status, e.value.code) == (500, "mixed_units")


def test_a_variable_with_no_rows_is_not_in_release(db):
    db["years"] = []
    with pytest.raises(FeedstockError) as e:
        fm.get_feedstock_series(None, "codornas", "brazil", "BR")
    assert (e.value.status, e.value.code) == (404, "not_in_release")


@pytest.mark.parametrize(("row", "known"), [({"found": 1}, True), (None, False)])
def test_one_municipality_is_checked_with_one_row(row, known):
    asked = []

    class Cur:
        def execute(self, sql, params):
            asked.append((sql, params))

        def fetchone(self):
            return row

    assert fm._exists(Cur(), "3509502") is known
    assert asked == [("SELECT 1 FROM municipalities WHERE ibge_code = %s", ("3509502",))]
