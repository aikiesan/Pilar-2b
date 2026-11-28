"""Reference city and state capital of the municipality profile (spec section 2)."""

import pytest

from app.services.profile_map import haversine_km
from app.services.profile_place import (
    CAPITAL_BY_UF,
    capital_of,
    find_seat,
    reference_city,
    seat_candidates,
)


def row(code, name, imm=("350004", "Itapeva"), inter=("3502", "Sorocaba"), lng=0.0, lat=0.0):
    return {
        "ibge_code": code,
        "municipality_name": name,
        "immediate_region_code": imm[0],
        "immediate_region": imm[1],
        "intermediate_region_code": inter[0],
        "intermediate_region": inter[1],
        "centroid_lng": lng,
        "centroid_lat": lat,
    }


# Real centroids from the database (28/11/2026)
ITABERA = row("3521705", "Itaberá", lng=-49.123883, lat=-23.905863)
ITAPEVA = row("3522406", "Itapeva", lng=-48.882284, lat=-23.896363)
SOROCABA = row("3552205", "Sorocaba", imm=("350001", "Sorocaba"), lng=-47.441970, lat=-23.470112)
SAO_PAULO = row(
    "3550308",
    "São Paulo",
    imm=("350031", "São Paulo"),
    inter=("3515", "São Paulo"),
    lng=-46.716986,
    lat=-23.682308,
)
REGION = [ITABERA, ITAPEVA, SOROCABA]


@pytest.mark.parametrize(
    "name, expected",
    [
        ("Itapeva", ["Itapeva"]),
        (
            "Caraguatatuba - Ubatuba - São Sebastião",
            ["Caraguatatuba - Ubatuba - São Sebastião", "Caraguatatuba"],
        ),
        (
            "Presidente Epitácio-Presidente Venceslau",
            ["Presidente Epitácio-Presidente Venceslau", "Presidente Epitácio"],
        ),
    ],
)
def test_seat_candidates(name, expected):
    assert seat_candidates(name) == expected


def test_hyphenated_municipality_name_matches_whole_before_split():
    rows = [row("3515103", "Embu-Guaçu"), row("9999999", "Embu")]
    assert find_seat("Embu-Guaçu", rows)["ibge_code"] == "3515103"


def test_composite_region_resolves_first_city():
    rows = [row("3510500", "Caraguatatuba"), row("3555406", "Ubatuba")]
    assert find_seat("Caraguatatuba - Ubatuba - São Sebastião", rows)["ibge_code"] == "3510500"


def test_find_seat_none_when_no_match():
    assert find_seat("Nowhere", REGION) is None


def test_reference_is_immediate_seat():
    ref = reference_city(ITABERA, REGION)
    expected = round(haversine_km(-49.123883, -23.905863, -48.882284, -23.896363), 1)
    assert ref == {"ibge_code": "3522406", "name": "Itapeva", "km": expected}
    assert 20 < ref["km"] < 30


def test_seat_itself_falls_back_to_intermediate_seat():
    assert reference_city(ITAPEVA, REGION)["name"] == "Sorocaba"


def test_intermediate_seat_itself_gets_none():
    assert reference_city(SOROCABA, REGION) is None


def test_unresolved_immediate_seat_falls_back_then_none():
    lost = row("1", "Lost", imm=("9", "Gone City"), inter=("8", "Also Gone"))
    assert reference_city(lost, [lost]) is None
    half = row("2", "Half", imm=("9", "Gone City"))
    assert reference_city(half, [half, SOROCABA])["name"] == "Sorocaba"


def test_reference_without_centroid_has_null_km():
    bare = dict(ITABERA, centroid_lat=None, centroid_lng=None)
    assert reference_city(bare, [bare, ITAPEVA])["km"] is None


def test_capital_distance_and_capital_itself_is_none():
    cap = capital_of(ITABERA, SAO_PAULO)
    assert cap["ibge_code"] == "3550308" and cap["name"] == "São Paulo"
    assert 230 < cap["km"] < 260
    assert capital_of(SAO_PAULO, SAO_PAULO) is None
    assert capital_of(ITABERA, None) is None


def test_capital_table_has_27_ufs_and_codes_start_with_uf_prefix():
    prefixes = {
        "AC": "12", "AL": "27", "AP": "16", "AM": "13", "BA": "29", "CE": "23", "DF": "53",
        "ES": "32", "GO": "52", "MA": "21", "MT": "51", "MS": "50", "MG": "31", "PA": "15",
        "PB": "25", "PR": "41", "PE": "26", "PI": "22", "RJ": "33", "RN": "24", "RS": "43",
        "RO": "11", "RR": "14", "SC": "42", "SP": "35", "SE": "28", "TO": "17",
    }  # fmt: skip
    assert len(CAPITAL_BY_UF) == 27
    assert CAPITAL_BY_UF["SP"] == "3550308" and CAPITAL_BY_UF["MG"] == "3106200"
    assert all(CAPITAL_BY_UF[uf].startswith(p) for uf, p in prefixes.items())


# ---------- region names that differ from the seat's name (review) ----------


@pytest.mark.parametrize(
    "region, municipality",
    [
        ("Juíz de Fora", "Juiz de Fora"),
        ("Santa Maria da Vitoria", "Santa Maria da Vitória"),
        ("Santana do Livramento", "Sant'Ana do Livramento"),
        ("Mirassol D'oeste", "Mirassol d'Oeste"),
        ("Itapagé", "Itapajé"),
        ("Cachoeiro do Itapemirim", "Cachoeiro de Itapemirim"),
    ],
)
def test_seat_found_despite_spelling_differences(region, municipality):
    assert find_seat(region, [row("1", municipality), row("2", "Other")])["ibge_code"] == "1"


def test_uba_points_to_juiz_de_fora():
    jf = row(
        "3136702", "Juiz de Fora", imm=("310043", "Juíz de Fora"), inter=("3106", "Juíz de Fora")
    )
    uba = row("3169901", "Ubá", imm=("310045", "Ubá"), inter=("3106", "Juíz de Fora"))
    uba_seat_self = dict(uba)
    assert reference_city(uba_seat_self, [uba, jf])["name"] == "Juiz de Fora"
