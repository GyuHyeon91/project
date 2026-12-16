import json

import pytest

from app.clients import (
    ClientError,
    CongestionClient,
    KakaoLocalClient,
    ODsayClient,
    SeoulArrivalClient,
    SeoulPositionClient,
    TMAPClient,
)


def _json_transport(payload):
    def transport(method, url, headers, body):
        return 200, json.dumps(payload).encode("utf-8")
    return transport


def test_odsay_parse():
    payload = {
        "result": {
            "path": [{
                "info": {"totalTime": 42, "totalWalk": 450, "payment": 1400,
                         "subwayTransitCount": 1, "busTransitCount": 1},
                "subPath": [{
                    "trafficType": 1,
                    "lane": [{"name": "수도권 2호선"}],
                    "passStopList": {"stations": [
                        {"stationName": "당산"}, {"stationName": "합정"},
                    ]},
                }],
            }]
        }
    }
    client = ODsayClient(api_key="test-key", transport=_json_transport(payload))
    routes = client.get_routes(126.9, 37.53, 126.91, 37.54)
    assert routes[0]["total_time_min"] == 42
    assert routes[0]["transfers"] == 2
    assert routes[0]["stations"] == ["당산", "합정"]


def test_odsay_missing_key_fails_clearly():
    client = ODsayClient(api_key="")
    with pytest.raises(ClientError):
        client.get_routes(0, 0, 1, 1)


def test_tmap_parse():
    payload = {
        "metaData": {"plan": {"itineraries": [{
            "totalTime": 873, "transferCount": 0, "totalWalkTime": 462,
            "fare": {"regular": {"totalFare": 1500}},
            "legs": [
                {"mode": "WALK"},
                {"mode": "BUS", "route": "간선:400",
                 "passStopList": {"stationList": [{"stationName": "강남역"}, {"stationName": "양재역"}]}},
            ],
        }]}}
    }
    client = TMAPClient(app_key="test-key", transport=_json_transport(payload))
    routes = client.get_routes(127.0, 37.5, 127.03, 37.47)
    assert routes[0]["total_time_min"] == 15  # 873초 -> 약 15분 (round)
    assert routes[0]["stations"] == ["강남역", "양재역"]


def test_seoul_arrival_parse_and_error():
    payload = {"realtimeStationArrival": {"code": "INFO-000", "row": [
        {"statnNm": "강남", "trainLineNm": "2호선", "bstatnNm": "성수",
         "barvlDt": "180", "arvlMsg2": "3분 후 도착"},
    ]}}
    client = SeoulArrivalClient(api_key="k", transport=_json_transport(payload))
    arrivals = client.get_arrivals("강남")
    assert arrivals[0]["arrival_sec"] == 180

    bad = {"realtimeStationArrival": {"code": "INFO-100", "message": "인증키 오류"}}
    bad_client = SeoulArrivalClient(api_key="k", transport=_json_transport(bad))
    with pytest.raises(ClientError):
        bad_client.get_arrivals("강남")


def test_kakao_keyword_search_parse():
    payload = {"documents": [{
        "place_name": "강남역", "road_address_name": "서울 강남구 강남대로 396",
        "address_name": "서울 강남구 역삼동 736-1", "x": "127.0276", "y": "37.4979",
    }]}
    client = KakaoLocalClient(api_key="k", transport=_json_transport(payload))
    places = client.search_keyword("강남역")
    assert places[0]["label"] == "강남역"
    assert places[0]["lat"] == 37.4979
    assert places[0]["lng"] == 127.0276


def test_kakao_nearby_parse():
    payload = {"documents": [{
        "place_name": "강남역버스정류장", "road_address_name": "서울 강남구 강남대로",
        "x": "127.0276", "y": "37.4979", "distance": "123",
    }]}
    client = KakaoLocalClient(api_key="k", transport=_json_transport(payload))
    places = client.search_nearby("버스", 127.0276, 37.4979, 2000)
    assert places[0]["distance"] == 123
    assert places[0]["lat"] == 37.4979


def test_seoul_position_parse():
    payload = {"realtimePosition": {"code": "INFO-000", "row": [
        {"statnNm": "강남", "trainNo": "2041", "trainSttus": 0},
        {"statnNm": "역삼", "trainNo": "2043", "trainSttus": 1},
    ]}}
    client = SeoulPositionClient(api_key="k", transport=_json_transport(payload))
    positions = client.get_positions("2호선")
    assert len(positions) == 2
    assert positions[0]["station"] == "강남"
    assert positions[0]["train_no"] == "2041"


def test_congestion_parse_average():
    payload = {"response": {"body": {"items": [
        {"congestionRate": 80, "regDt": "2026-12-16 16:00"},
        {"congestionRate": 100, "regDt": "2026-12-16 16:00"},
    ]}}}
    client = CongestionClient(service_key="k", transport=_json_transport(payload))
    info = client.get_congestion("2")
    assert info["avg_congestion_rate"] == 90.0
    assert info["sample_count"] == 2
