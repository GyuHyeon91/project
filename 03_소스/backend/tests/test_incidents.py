import json

from app.clients import NtceClient
from app.incidents import IncidentStore
from app.sample_graph import build_sample_graph


def _transport(payload):
    def transport(method, url, headers, body):
        return 200, json.dumps(payload).encode("utf-8")
    return transport


def test_ntce_parse():
    payload = {"response": {"header": {"resultCode": "00"}, "body": {"items": {"item": [{
        "noftTtl": "2호선 강남역 지연 안내",
        "noftCn": "강남역 인근에서 열차 지연이 발생했습니다.",
        "noftOcrnDt": "20261216170000",
        "xcseSitnBgngDt": "20261216170000",
        "xcseSitnEndDt": "20261216190000",
        "lineNmLst": "2호선",
        "stnSctnCdLst": "222",
        "noftSeCd": "01",
        "nonstopYn": "N",
        "upbdnbSe": "상행",
    }]}}}}
    client = NtceClient(service_key="k", transport=_transport(payload))
    notices = client.get_notices()
    assert notices[0]["title"] == "2호선 강남역 지연 안내"
    assert notices[0]["lines"] == ["2호선"]


class FakeNtceClient:
    enabled = True

    def get_notices(self):
        return [{
            "source": "seoul_metro_ntce",
            "title": "샘플1호선 다온역 지연",
            "message": "다온역 인근 지연",
            "type_code": "01",
            "occurred_at": "20261216170000",
            "started_at": "20261216170000",
            "ended_at": "29990101000000",
            "lines": ["샘플1호선"],
            "station_codes": [],
            "nonstop": "N",
            "direction": "상행",
        }]


def test_store_matches_route_stations():
    graph = build_sample_graph()
    store = IncidentStore(client=FakeNtceClient())
    store.refresh(0, graph)
    matched = store.match_route(["가온", "다온", "라온"], ["샘플1호선"])
    assert len(matched) == 1
    assert matched[0]["matched_stations"] == ["다온"]
    assert store.match_route(["가온", "나래"], ["샘플1호선"]) == []
