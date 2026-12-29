"""One state of a Monitor map: which municipalities stay, and the classes over them."""

import copy
import statistics

import pytest

from app.services.monitor_state import narrow_to_state, state_code

SP = {f"35{n:05d}": float(n) for n in range(1, 11)}
MG = {f"31{n:05d}": float(n * 1000) for n in range(1, 11)}


def _map(**over):
    return {
        "level": "municipality",
        "year": 2024,
        "values": {**SP, "3599998": 0.0, "3599999": None, **MG},
        "counts": {"with_value": 20, "total": 22},
        "breaks": [1.0, 2.0, 3.0, 4.0],
        "classing": "quantile",
        "breaks_source": "bbp",
        **over,
    }


def test_state_code_reads_the_sigla_in_any_case():
    assert state_code("SP") == "35"
    assert state_code("mg") == "31"


@pytest.mark.parametrize("uf", ["XX", "35", "São Paulo", "S"])
def test_state_code_is_none_for_what_is_not_a_state(uf):
    assert state_code(uf) is None


def test_only_the_state_stays_and_zero_and_null_stay_apart():
    out = narrow_to_state(_map(), "SP")
    assert set(out["values"]) == {*SP, "3599998", "3599999"}
    assert out["values"]["3599998"] == 0.0
    assert out["values"]["3599999"] is None
    assert out["counts"] == {"with_value": 10, "total": 12}
    assert out["uf"] == "SP"


def test_breaks_are_quintiles_of_the_state_positive_values():
    out = narrow_to_state(_map(), "SP")
    assert out["breaks"] == statistics.quantiles(SP.values(), n=5, method="inclusive")
    assert (out["classing"], out["breaks_source"]) == ("quantile", "api_state")


def test_fewer_than_five_positive_values_give_no_breaks():
    out = narrow_to_state(_map(values={"3500001": 1.0, "3500002": 2.0, **MG}), "SP")
    assert out["breaks"] is None


def test_the_ratio_keeps_its_fixed_classes_and_counts_every_value():
    ratio = _map(
        values={"3500001": 0.0, "3500002": 1.2, "3500003": None, **MG},
        breaks=[0.5, 0.8, 1.25, 2.0],
        classing="fixed",
        breaks_source="fixed",
    )
    out = narrow_to_state(ratio, "SP")
    assert out["breaks"] == [0.5, 0.8, 1.25, 2.0]
    assert (out["classing"], out["breaks_source"]) == ("fixed", "fixed")
    assert out["counts"] == {"with_value": 2, "total": 3}


def test_the_national_answer_is_left_as_it_was():
    national = _map()
    before = copy.deepcopy(national)
    narrow_to_state(national, "SP")
    assert national == before
