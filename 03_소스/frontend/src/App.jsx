import { useEffect, useState } from "react";

export default function App() {
  const [stations, setStations] = useState([]);
  const [isSample, setIsSample] = useState(true);
  const [engine, setEngine] = useState("graph");
  const [originStation, setOriginStation] = useState("");
  const [destinationStation, setDestinationStation] = useState("");
  const [originLat, setOriginLat] = useState("");
  const [originLng, setOriginLng] = useState("");
  const [destLat, setDestLat] = useState("");
  const [destLng, setDestLng] = useState("");
  const [deadline, setDeadline] = useState("");
  const [disrupted, setDisrupted] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/stations")
      .then((r) => r.json())
      .then((data) => {
        setStations(data.stations || []);
        setIsSample(Boolean(data.is_sample));
        if (data.stations?.length >= 2) {
          setOriginStation(data.stations[0]);
          setDestinationStation(data.stations[data.stations.length - 1]);
        }
      })
      .catch(() => setError("역 목록을 불러오지 못했습니다. 백엔드 서버가 실행 중인지 확인하세요."));
  }, []);

  function useGps() {
    if (!navigator.geolocation) {
      setError("이 브라우저는 위치 정보를 지원하지 않습니다.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOriginLat(String(pos.coords.latitude));
        setOriginLng(String(pos.coords.longitude));
      },
      () => setError("위치 권한이 없어 GPS를 가져오지 못했습니다. 좌표를 직접 입력하세요.")
    );
  }

  async function search() {
    setError("");
    setLoading(true);
    const payload = {
      engine,
      origin_station: originStation || undefined,
      destination_station: destinationStation || undefined,
      origin: {
        lat: originLat === "" ? undefined : Number(originLat),
        lng: originLng === "" ? undefined : Number(originLng),
      },
      destination: {
        lat: destLat === "" ? undefined : Number(destLat),
        lng: destLng === "" ? undefined : Number(destLng),
      },
      deadline: deadline || undefined,
      disrupted_stations: disrupted
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };
    try {
      const resp = await fetch("/api/routes/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.detail || "요청에 실패했습니다.");
        setResult(null);
      } else {
        setResult(data);
      }
    } catch {
      setError("백엔드에 연결하지 못했습니다. 서버를 먼저 실행하세요.");
    } finally {
      setLoading(false);
    }
  }

  const stationOptions = stations.map((s) => (
    <option key={s} value={s}>
      {s}
    </option>
  ));

  return (
    <main className="page">
      <h1>교통 차질 우회 경로 비교</h1>
      <p className="subtitle">
        전철이 멈췄을 때 여러 우회 대안을 비교해 드립니다.
        {isSample && " (현재 데모 데이터: 샘플 네트워크)"}
      </p>

      <section className="card">
        <label>
          경로 엔진
          <select value={engine} onChange={(e) => setEngine(e.target.value)}>
            <option value="graph">자체 지하철 그래프</option>
            <option value="auto">자동 (사용 가능한 엔진)</option>
            <option value="odsay">ODsay (API 키 필요)</option>
            <option value="tmap">TMAP 대중교통 (API 키 필요)</option>
          </select>
        </label>

        <div className="grid2">
          <label>
            출발역
            <select value={originStation} onChange={(e) => setOriginStation(e.target.value)}>
              <option value="">선택</option>
              {stationOptions}
            </select>
          </label>
          <label>
            도착역
            <select value={destinationStation} onChange={(e) => setDestinationStation(e.target.value)}>
              <option value="">선택</option>
              {stationOptions}
            </select>
          </label>
        </div>

        <div className="grid2">
          <label>
            출발 좌표 (위도, 경도)
            <input value={originLat} onChange={(e) => setOriginLat(e.target.value)} placeholder="37.5665" />
            <input value={originLng} onChange={(e) => setOriginLng(e.target.value)} placeholder="126.9780" />
          </label>
          <label>
            도착 좌표 (위도, 경도)
            <input value={destLat} onChange={(e) => setDestLat(e.target.value)} placeholder="37.4979" />
            <input value={destLng} onChange={(e) => setDestLng(e.target.value)} placeholder="127.0276" />
          </label>
        </div>
        <button type="button" className="secondary" onClick={useGps}>
          현재 위치(GPS)로 출발 좌표 채우기
        </button>

        <div className="grid2">
          <label>
            도착 마감 시간
            <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </label>
          <label>
            차질이 발생한 역 (쉼표 구분)
            <input value={disrupted} onChange={(e) => setDisrupted(e.target.value)} placeholder="예: 다온" />
          </label>
        </div>

        <button type="button" className="primary" onClick={search} disabled={loading}>
          {loading ? "찾는 중..." : "우회 경로 찾기"}
        </button>
        {error && <p className="error">{error}</p>}
        <p className="note">위치는 경로 계산에만 사용하며 서버에 저장하지 않습니다.</p>
      </section>

      {result && (
        <section className="card">
          <h2>비교 결과</h2>
          {(result.warnings || []).map((w, i) => (
            <p key={i} className="warning">
              {w}
            </p>
          ))}
          {result.routes?.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>경로</th>
                  <th>예상 도착</th>
                  <th>마감 여유</th>
                  <th>소요</th>
                  <th>환승</th>
                  <th>도보</th>
                  <th>혼잡도</th>
                  <th>교통</th>
                  <th>차질 포함</th>
                </tr>
              </thead>
              <tbody>
                {result.routes.map((r) => (
                  <tr key={r.id} className={r.id === result.recommendation?.recommended_id ? "recommended" : ""}>
                    <td>{(r.lines || []).join(", ") || r.source}</td>
                    <td>{r.expected_arrival || "-"}</td>
                    <td>{r.deadline_buffer_min == null ? "-" : `${r.deadline_buffer_min}분`}</td>
                    <td>{r.total_time_min}분</td>
                    <td>{r.transfers}회</td>
                    <td>{r.walk_min}분</td>
                    <td>{r.congestion_label || "정보 없음"}</td>
                    <td>{r.traffic_label || "-"}</td>
                    <td>{r.includes_disrupted ? "예" : "아니오"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>찾은 대안 경로가 없습니다.</p>
          )}

          {result.recommendation && (
            <div className="recommendation">
              <h3>{result.recommendation.summary}</h3>
              <ul>
                {(result.recommendation.reasons || []).map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
              {(result.recommendation.caveats || []).length > 0 && (
                <>
                  <h4>주의사항</h4>
                  <ul>
                    {result.recommendation.caveats.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </>
              )}
              <p className="note">설명 방식: {result.recommendation.method}</p>
            </div>
          )}

          <h3>데이터 출처</h3>
          <ul>
            {(result.sources || []).map((s, i) => (
              <li key={i}>
                {s.name} — {s.fetched_at}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
