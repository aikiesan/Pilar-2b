"""Map rules of the municipality profile, ported from the approved mock.

Reference: docs/superpowers/specs/2026-11-28-perfil-municipal-seo/build_mock.py
(`Proj`, `hav`, frame ± 0.62, `free`, `clear`, `RESERVED`, scale bar).
"""

import pytest

from app.services.profile_map import (
    MAP_H,
    Feature,
    Proj,
    frame_from_bbox,
    haversine_km,
    place_labels,
    scale_bar,
)


def test_haversine_known_distances():
    assert haversine_km(-46.6333, -23.5505, -46.6333, -23.5505) == 0
    # São Paulo → Rio de Janeiro city centres, ~361 km great circle
    assert haversine_km(-46.6333, -23.5505, -43.1729, -22.9068) == pytest.approx(360.7, abs=1)
    # one degree of latitude
    assert haversine_km(0, 0, 0, 1) == pytest.approx(111.19, abs=0.05)


def test_frame_is_centre_plus_minus_062_extent():
    assert frame_from_bbox(0, 0, 10, 4) == pytest.approx((-1.2, -0.48, 11.2, 4.48))


def test_proj_round_trip_and_svg_affine():
    p = Proj.fit(-50, -25, -48, -23, 760, 560)
    x, y = p.p(-49, -24)
    assert p.inverse(x, y) == pytest.approx((-49, -24))
    a, e, xo, yo = p.affine()
    # ST_AsSVG writes -y, so the affine must yield -screen_y
    assert (a * -49 + xo, -(e * -24 + yo)) == pytest.approx((x, y))


def test_proj_centres_the_frame_in_the_viewport():
    p = Proj.fit(-50, -25, -48, -23, 760, 560)
    assert p.p(-49, -24) == pytest.approx((380, 280))


def test_viewport_covers_frame():
    p = Proj.fit(-50, -25, -48, -23, 760, 560)
    vx0, vy0, vx1, vy1 = p.viewport_bbox()
    assert vx0 <= -50 and vy0 <= -25 and vx1 >= -48 and vy1 >= -23
    assert p.p(vx0, vy1) == pytest.approx((0, 0), abs=1e-6)
    assert p.p(vx1, vy0) == pytest.approx((760, 560), abs=1e-6)


def test_px_per_km():
    p = Proj.fit(-50, -25, -48, -23, 760, 560)
    assert p.px_per_km == pytest.approx(p.s / 111.32)


@pytest.mark.parametrize("ppk, km", [(4.0, 20), (0.7, 100), (20.0, 5), (1.5, 50), (9.0, 10)])
def test_scale_bar_steps_keep_60_to_160_px(ppk, km):
    bar = scale_bar(ppk)
    assert bar["km"] == km and 60 <= bar["px"] <= 160


def test_scale_bar_prefers_20_km():
    assert scale_bar(5.0)["km"] == 20


def _self():
    return Feature("1", "Itaberá", "SP", 380, 280, 1, "self")


def test_neighbours_always_labelled_with_uf_suffix_outside_home_state():
    feats = [
        _self(),
        Feature("2", "Sengés", "PR", 300, 200, 1, "neighbour"),
        Feature("3", "Itapeva", "SP", 450, 250, 1, "neighbour"),
    ]
    labels = place_labels(feats, "SP")
    texts = {lb["text"] for lb in labels}
    assert {"Itaberá", "Sengés (PR)", "Itapeva"} <= texts
    me = next(lb for lb in labels if lb["kind"] == "self")
    assert (me["x"], me["y"]) == (380, 282)


def test_other_labels_skip_collisions_reserved_corners_and_edges():
    feats = [
        _self(),
        Feature("4", "Big", "SP", 382, 282, 9, "other"),  # collides with self
        Feature("5", "Corner", "SP", 700, 20, 8, "other"),  # capital label corner
        Feature("6", "Inset", "SP", 100, 500, 7, "other"),  # inset corner
        Feature("7", "Edge", "SP", 10, 280, 6, "other"),  # within 30 px of edge
        Feature("8", "Fine", "SP", 200, 150, 5, "other"),
    ]
    others = [lb["text"] for lb in place_labels(feats, "SP") if lb["kind"] == "other"]
    assert others == ["Fine"]


def test_others_are_tried_by_descending_area():
    feats = [
        _self(),
        Feature("a", "Small", "SP", 200, 150, 1, "other"),
        Feature("b", "Large", "SP", 205, 152, 9, "other"),
    ]
    others = [lb["text"] for lb in place_labels(feats, "SP") if lb["kind"] == "other"]
    assert others == ["Large"]


def test_other_in_another_state_gets_uf_suffix():
    feats = [_self(), Feature("c", "Sengés", "PR", 200, 150, 1, "other")]
    assert "Sengés (PR)" in {lb["text"] for lb in place_labels(feats, "SP")}


# ---------- edge cases found on the 20-map contact sheet ----------

CHAR_W = {"self": 9.5, "self_outside": 9.5, "neighbour": 8.0, "city": 8.0, "other": 6.5}


def _box(lb):
    w = len(lb["text"]) * CHAR_W[lb["kind"]]
    cx = lb["x"] + w / 2 if lb["kind"] == "city" else lb["x"]
    return cx, lb["y"], w


def _overlap(a, b):
    (ax, ay, aw), (bx, by, bw) = _box(a), _box(b)
    return abs(ax - bx) < (aw + bw) / 2 and abs(ay - by) < 14


def _big_self(x=380, y=280):
    return Feature("1", "Itaberá", "SP", x, y, 1, "self", bw=200, top=y - 80, bottom=y + 80)


def test_city_label_replaces_the_neighbour_label_of_the_same_city():
    feats = [_big_self(), Feature("3", "Itapeva", "SP", 470, 270, 1, "neighbour")]
    city = {"ibge_code": "3", "name": "Itapeva", "km": 24.6, "x": 470.0, "y": 270.0}
    labels = place_labels(feats, "SP", city=city)
    assert [lb["text"] for lb in labels if lb["kind"] == "city"] == ["Itapeva · 25 km"]
    assert not [lb for lb in labels if lb["kind"] == "neighbour"]
    c = next(lb for lb in labels if lb["kind"] == "city")
    assert (c["x"], c["y"]) == (478, 274)


def test_city_without_distance_has_name_only():
    city = {"ibge_code": "3", "name": "Itapeva", "km": None, "x": 470.0, "y": 270.0}
    labels = place_labels([_big_self()], "SP", city=city)
    assert "Itapeva" in {lb["text"] for lb in labels if lb["kind"] == "city"}


def test_neighbour_labels_never_overlap_self_or_each_other():
    feats = [_big_self()] + [
        Feature(str(i), f"Neighbour {i}", "SP", 380 + i, 285 + i, 10 - i, "neighbour")
        for i in range(6)
    ]
    labels = place_labels(feats, "SP")
    assert any(lb["kind"] == "self" for lb in labels)
    for i, a in enumerate(labels):
        for b in labels[i + 1 :]:
            assert not _overlap(a, b), (a, b)


def test_crowded_neighbour_moves_up_or_down_before_being_dropped():
    feats = [
        _big_self(),
        Feature("2", "Mairiporã", "SP", 600, 100, 5, "neighbour"),
        Feature("3", "Caieiras", "SP", 600, 104, 4, "neighbour"),
    ]
    by_text = {lb["text"]: lb for lb in place_labels(feats, "SP")}
    assert {"Mairiporã", "Caieiras"} <= set(by_text)
    assert abs(by_text["Caieiras"]["y"] - by_text["Mairiporã"]["y"]) >= 14


def test_self_too_narrow_for_its_name_is_labelled_outside_above():
    me = Feature("1", "São Caetano do Sul", "SP", 380, 280, 1, "self", bw=20, top=270, bottom=290)
    lb = next(lb for lb in place_labels([me], "SP") if lb["kind"].startswith("self"))
    assert lb["kind"] == "self_outside" and (lb["x"], lb["y"]) == (380, 262)


def test_self_outside_goes_below_when_there_is_no_room_above():
    me = Feature("1", "Ilha Comprida", "SP", 380, 30, 1, "self", bw=20, top=20, bottom=60)
    lb = next(lb for lb in place_labels([me], "SP") if lb["kind"].startswith("self"))
    assert lb["kind"] == "self_outside" and lb["y"] == 78


def test_scale_bar_corner_is_reserved():
    feats = [_big_self(), Feature("9", "Registro", "SP", 690, 530, 9, "other")]
    assert "Registro" not in {lb["text"] for lb in place_labels(feats, "SP")}


def test_long_other_names_near_the_edge_are_skipped_not_cut():
    feats = [_big_self(), Feature("9", "Santa Rita do Pardo", "MS", 60, 300, 9, "other")]
    assert not [lb for lb in place_labels(feats, "SP") if lb["kind"] == "other"]


def test_neighbour_near_the_edge_is_shifted_inside():
    feats = [_big_self(), Feature("9", "Cabeceira Grande", "SP", 20, 300, 9, "neighbour")]
    lb = next(lb for lb in place_labels(feats, "SP") if lb["kind"] == "neighbour")
    assert lb["x"] - len(lb["text"]) * 8 / 2 >= 4


def test_thin_diagonal_self_with_wide_bbox_is_labelled_outside():
    # Ilha Comprida: a 300 px wide bbox, 12 px across at the label
    me = Feature("1", "Ilha Comprida", "SP", 380, 280, 1, "self", bw=300, top=200, bottom=360,
                 row_w=12)  # fmt: skip
    lb = next(lb for lb in place_labels([me], "SP") if lb["kind"].startswith("self"))
    assert lb["kind"] == "self_outside"


def test_compact_self_keeps_the_inside_label():
    me = Feature("1", "Itaberá", "SP", 380, 280, 1, "self", bw=110, top=200, bottom=360,
                 row_w=80)  # fmt: skip
    lb = next(lb for lb in place_labels([me], "SP") if lb["kind"].startswith("self"))
    assert lb["kind"] == "self"


def test_neighbour_on_the_inset_edge_moves_up_instead_of_vanishing():
    # Itararé: Sengés (PR) anchors just inside the inset corner
    feats = [_big_self(500, 200), Feature("9", "Sengés", "PR", 235, 349, 9, "neighbour")]
    lb = next(lb for lb in place_labels(feats, "SP") if lb["kind"] == "neighbour")
    assert lb["text"] == "Sengés (PR)" and lb["y"] < 320


# ---------- reference-city label placement (review) ----------


def _city(x, y, name="Patos de Minas", km=112.0):
    return {"ibge_code": "3", "name": name, "km": km, "x": x, "y": y}


def test_city_label_reads_right_of_its_point_by_default():
    c = next(
        lb for lb in place_labels([_big_self()], "SP", city=_city(300, 120)) if lb["kind"] == "city"
    )
    assert c["anchor"] == "start" and (c["x"], c["y"]) == (308, 124)


def test_city_label_flips_left_near_the_right_edge():
    c = next(
        lb for lb in place_labels([_big_self()], "SP", city=_city(700, 300)) if lb["kind"] == "city"
    )
    assert c["anchor"] == "end" and c["x"] == 692


def test_city_label_in_a_reserved_corner_is_dropped_and_the_neighbour_label_returns():
    feats = [_big_self(), Feature("3", "Patos de Minas", "MG", 640, 450, 5, "neighbour")]
    labels = place_labels(feats, "MG", city=_city(640, 530))
    assert not [lb for lb in labels if lb["kind"] == "city"]
    assert "Patos de Minas" in {lb["text"] for lb in labels if lb["kind"] == "neighbour"}


# PR 5b: the region map labels many members and has no inset or capital label.
def _member(code, name, x, y, area=1.0):
    return Feature(code, name, "SP", x, y, area, "member")


def test_member_kind_is_labelled():
    feats = [_member("1", "Itapeva", 300, 200, 5), _member("2", "Itaberá", 500, 350, 3)]
    labels = place_labels(feats, "SP")
    assert [lb["kind"] for lb in labels] == ["member", "member"]
    assert {lb["text"] for lb in labels} == {"Itapeva", "Itaberá"}


def test_corners_reserved_by_default():
    feats = [_member("1", "Taquarivaí", 40, MAP_H - 60)]
    assert place_labels(feats, "SP") == []


def test_corners_free_when_not_reserved():
    feats = [_member("1", "Taquarivaí", 40, MAP_H - 60)]
    labels = place_labels(feats, "SP", reserve_corners=False)
    assert [lb["text"] for lb in labels] == ["Taquarivaí"]
