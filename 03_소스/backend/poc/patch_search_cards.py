from pathlib import Path

path = Path(__file__).resolve().parents[2] / "frontend" / "src" / "App.jsx"
text = path.read_text(encoding="utf-8")
start_marker = "{result.routes?.length > 0 ? ("
end_marker = "{result.recommendation && ("
start = text.index(start_marker)
end = text.index(end_marker, start)

replacement = """{result.routes?.length > 0 ? (
                  <div className="route-cards">
                    {result.routes.map((r, idx) => {
                      const maxScore = Math.max(...result.routes.map((x) => x.score_min || x.total_time_min || 1), 1);
                      const score = r.score_min || r.total_time_min || 0;
                      const pct = Math.max(8, Math.round((score / maxScore) * 100));
                      const isRec = r.id === result.recommendation?.recommended_id;
                      return (
                        <article key={r.id} className={isRec ? "route-card recommended" : "route-card"}>
                          <div className="route-card-top">
                            <div>
                              <span className="route-rank">
                                #{idx + 1} {isRec && <span className="rec-badge">추천</span>}
                              </span>
                              <h3>{(r.lines || []).join(" → ") || r.source}</h3>
                              <p className="route-summary-line">
                                {(r.segments || []).map((s) => `${s.from}→${s.to}`).join(" · ") || (r.stations || []).slice(0, 4).join(" → ")}
                              </p>
                            </div>
                            <div className="route-time">
                              <strong>{r.total_time_min}분</strong>
                              <span>예상 도착 {r.expected_arrival || "-"}</span>
                            </div>
                          </div>
                          <div className="metric-chips">
                            <span>마감 여유 {r.deadline_buffer_min == null ? "-" : `${r.deadline_buffer_min}분`}</span>
                            <span>환승 {r.transfers}회</span>
                            <span>도보 {r.walk_min}분</span>
                            <span>혼잡도 {r.congestion_label || "정보 없음"}</span>
                            <span>요금 {r.fare_krw || r.fare ? `${(r.fare_krw || r.fare).toLocaleString()}원` : "-"}</span>
                            <span>교통 {r.traffic_label || "-"}</span>
                            <span>차질 포함 {r.includes_disrupted ? "예" : "아니오"}</span>
                            <span>점수 {score}분</span>
                          </div>
                          <div className="score-track">
                            <span style={{ width: `${pct}%` }} />
                          </div>
                          <details>
                            <summary>구간 상세</summary>
                            {(r.segments || []).map((seg, i) => (
                              <p key={i} className="segment">
                                <span className="line-badge" style={{ background: seg.line?.includes("2") ? "#00a84d" : "#2563eb" }}>
                                  {seg.line || seg.mode}
                                </span>{" "}
                                {seg.from} → {seg.to} ({(seg.stations || []).join(" → ")})
                              </p>
                            ))}
                            {r.realtime_arrivals && (
                              <div>
                                <h4>실시간 도착 정보</h4>
                                {Object.entries(r.realtime_arrivals).map(([station, arrs]) => (
                                  <p key={station} className="segment">
                                    {station}: {(arrs || []).map((a) => a.message || `${Math.round((a.arrival_sec || 0) / 60)}분`).join(", ") || "정보 없음"}
                                  </p>
                                ))}
                              </div>
                            )}
                            {r.traffic_coverage && (
                              <p className="note">
                                교통정보 커버리지 {Math.round((r.traffic_coverage.coverage || 0) * 100)}% · 평균 속도{" "}
                                {r.traffic_coverage.avg_speed_kmh ?? "-"} km/h
                              </p>
                            )}
                            {r.note && <p className="note">{r.note}</p>}
                          </details>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p>찾은 대안 경로가 없습니다.</p>
                )}

                """

path.write_text(text[:start] + replacement + text[end:], encoding="utf-8")
print("patched", path)
