import csv

from app.congestion_history import CongestionHistory


def _write_fixture(tmp_path):
    path = tmp_path / "congestion.csv"
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["구분", "호선", "역번호", "역명", "상하구분", "8시00분", "8시30분", "17시00분"])
        w.writerow(["평일", "2호선", "222", "강남", "상행", 120, 160, 90])
        w.writerow(["토요일", "2호선", "222", "강남", "상행", 60, 70, 80])
        w.writerow(["평일", "2호선", "223", "역삼", "상행", 100, 130, 70])
    return str(path)


def test_history_query_by_station_day_time(tmp_path):
    hist = CongestionHistory.load(_write_fixture(tmp_path))
    result = hist.query("강남", "weekday", 8 * 60 + 20)
    assert result["available"] is True
    assert result["slot"] == "08:00"
    assert result["rows"][0]["congestion_rate"] == 120.0
    assert result["rows"][0]["congestion_label"] == "매우 혼잡"


def test_history_top_stations(tmp_path):
    hist = CongestionHistory.load(_write_fixture(tmp_path))
    top = hist.top_stations("weekday", 8 * 60 + 35, limit=5)
    assert top[0]["station"] == "강남"
    assert top[0]["congestion_rate"] == 160.0
    assert hist.avg_rate_for_stations(["강남", "역삼"], "weekday", 8 * 60 + 30) == 145.0
    points = hist.map_points("weekday", 8 * 60 + 35)
    forecast = hist.forecast("강남", "weekday", 8 * 60 + 5, slots=2)
    assert forecast["available"] is True
    assert [f["slot"] for f in forecast["forecast"]] == ["08:00", "08:30"]
    assert forecast["forecast"][1]["congestion_rate"] == 160.0
    segs = hist.segments_for_edges([("2호선", "강남", "역삼")], "weekday", 8 * 60 + 35, min_rate=80)
    assert segs and segs[0]["congestion_rate"] == 145.0
    rates = {p["station"]: p["congestion_rate"] for p in points}
    assert rates["강남"] == 160.0
    assert rates["역삼"] == 130.0
