import json

from app.routing import ValhallaRouteClient, decode_polyline, get_map_route


def test_decode_polyline_precision5():
    encoded = "_p~iF~ps|U_ulLnnqC_mqNvxq`@"
    points = decode_polyline(encoded, precision=1e5)
    assert abs(points[0][0] - 38.5) < 0.01
    assert abs(points[0][1] + 120.2) < 0.01


def test_valhalla_parse():
    # precision 1e6 인코딩 셰이프 픽스처는 클라이언트 목업 응답으로 대체합니다.
    payload = {"trip": {"summary": {"length": 0.87, "time": 816}, "legs": [{
        "shape": "",
        "maneuvers": [{"instruction": "직진하세요", "street_names": ["강남대로"], "length": 0.5, "time": 300}],
    }]}}

    def transport(method, url, headers, body):
        return 200, json.dumps(payload).encode("utf-8")

    client = ValhallaRouteClient(transport=transport)
    # shape가 비어 있으면 기하는 비지만 요약은 파싱됩니다. 실제 응답에서는 shape가 채워집니다.
    result = client.get_route({"lat": 37.4979, "lng": 127.0276}, {"lat": 37.5006, "lng": 127.0365}, "walk")
    assert result["distance_km"] == 0.87
    assert result["duration_min"] == 14
    assert result["instructions"][0]["street"] == "강남대로"


def test_fallback_straight_on_failure():
    class Failing:
        def get_route(self, origin, destination, mode):
            raise RuntimeError("network down")

    result = get_map_route({"lat": 37.4979, "lng": 127.0276}, {"lat": 37.5006, "lng": 127.0365}, "walk", client=Failing())
    assert result["fallback"] is True
    assert len(result["geometry"]) == 2
