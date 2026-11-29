"""Contact sheet of profile maps, for the visual review before the page PR."""

from scripts import render_profile_maps as rpm

PROFILE = {
    "ibge_code": "3521705",
    "name": "Itaberá",
    "uf": "SP",
    "place": {
        "nearest_city": {"ibge_code": "3522406", "name": "Itapeva", "km": 24.6},
        "capital": {"ibge_code": "3550308", "name": "São Paulo", "km": 246.1},
        "map": {
            "viewbox": "0 0 760 560",
            "self": {"ibge_code": "3521705", "name": "Itaberá", "d": "M1 1L9 9Z"},
            "neighbours": [
                {"ibge_code": "4126306", "name": "Sengés", "uf": "PR", "d": "M2 2Z",
                 "in_scope": False},
            ],  # fmt: skip
            "others": [{"ibge_code": "1", "name": "A<b>", "uf": "SP", "d": "M3 3Z"}],
            "states": [{"uf": "PR", "d": "M0 0L5 5"}],
            "labels": [
                {"text": "Sengés (PR)", "x": 300, "y": 200, "kind": "neighbour"},
                {"text": "A<b>", "x": 100, "y": 100, "kind": "other"},
                {"text": "Itapeva · 25 km", "x": 458, "y": 254, "kind": "city"},
                {"text": "Itaberá", "x": 380, "y": 282, "kind": "self"},
            ],
            "points": {"self": [380.0, 280.0], "nearest_city": [450.0, 250.0]},
            "scale": {"km": 20, "px": 75.7},
        },
        "inset": {
            "viewbox": "0 0 220 150",
            "state": "M0 0Z",
            "region": "M1 1Z",
            "self": "M2 2Z",
            "self_point": [100.0, 80.0],
            "capital_point": [180.0, 90.0],
        },
    },
}


def test_sheet_draws_map_labels_scale_and_inset():
    html = rpm.render_sheet([PROFILE])
    assert '<svg viewBox="0 0 760 560"' in html
    assert 'class="inset" viewBox="0 0 220 150"' in html
    assert ">Itaberá</text>" in html and "Sengés (PR)" in html
    assert "20 km" in html
    assert "São Paulo ↗ 246 km" in html
    assert "Itapeva · 25 km" in html
    assert "None" not in html


def test_city_point_and_outside_self_label_are_drawn():
    html = rpm.render_sheet([PROFILE])
    assert 'class="m-city"' in html and 'class="m-city-lbl">Itapeva · 25 km<' in html
    labels = PROFILE["place"]["map"]["labels"] + [
        {"text": "São Caetano do Sul", "x": 1, "y": 2, "kind": "self_outside"}
    ]
    place = dict(PROFILE["place"], map=dict(PROFILE["place"]["map"], labels=labels))
    assert 'class="m-self-out">São Caetano do Sul<' in rpm.render_sheet(
        [dict(PROFILE, place=place)]
    )


def test_names_are_escaped():
    assert "A<b>" not in rpm.render_sheet([PROFILE])


def test_missing_map_and_capital_render_a_note_not_none():
    bare = dict(PROFILE, place=dict(PROFILE["place"], map=None, capital=None, nearest_city=None))
    html = rpm.render_sheet([bare])
    assert "sem mapa" in html and "None" not in html


def test_default_list_has_twenty_codes():
    assert len(rpm.DEFAULT_CODES) == 20
    assert all(len(c) == 7 and c.isdigit() for c in rpm.DEFAULT_CODES)


def test_end_anchored_city_label_keeps_its_anchor():
    labels = [{"text": "Patos · 9 km", "x": 600, "y": 300, "kind": "city", "anchor": "end"}]
    place = dict(PROFILE["place"], map=dict(PROFILE["place"]["map"], labels=labels))
    assert 'text-anchor="end">Patos · 9 km<' in rpm.render_sheet([dict(PROFILE, place=place)])
