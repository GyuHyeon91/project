from app.clients import ClientError
from app.service import recommend


class FakeSeoulClient:
    enabled = True

    def __init__(self):
        self.calls = 0

    def get_arrivals(self, station, rows=15):
        self.calls += 1
        raise ClientError("서울 열린데이터 오류 ERROR-338: 해당 인증키로는 실시간 서비스를 사용할 수 없습니다.")


class DisabledClient:
    enabled = False


def test_realtime_auth_failure_stops_after_first_station():
    fake = FakeSeoulClient()
    result = recommend(
        {
            "engine": "graph",
            "origin_station": "강남",
            "destination_station": "홍대입구",
            "include_weather": False,
            "include_walk_taxi": False,
        },
        clients={
            "seoul": fake,
            "congestion": DisabledClient(),
            "traffic": DisabledClient(),
        },
    )
    assert fake.calls == 1
    realtime_warnings = [w for w in result["warnings"] if "실시간 도착 조회 중단" in w]
    assert len(realtime_warnings) == 1
    assert result["routes"]
