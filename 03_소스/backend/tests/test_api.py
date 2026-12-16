from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_has_no_secret_values():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert set(data["keys_set"].keys()) >= {"ODSAY_API_KEY", "TMAP_APP_KEY"}
    assert all(isinstance(v, bool) for v in data["keys_set"].values())


def test_stations_endpoint():
    resp = client.get("/api/stations")
    assert resp.status_code == 200
    assert "가온" in resp.json()["stations"]


def test_recommend_with_sample_graph():
    resp = client.post("/api/routes/recommend", json={
        "engine": "graph",
        "origin_station": "가온",
        "destination_station": "카온",
        "deadline": "2026-12-16T17:00:00+09:00",
    })
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["routes"]) >= 1
    assert data["routes"][0]["transfers"] == 1
    assert data["recommendation"]["recommended_id"] == data["routes"][0]["id"]
    assert data["graph_is_sample"] is True


def test_favorites_crud(tmp_path, monkeypatch):
    monkeypatch.setenv("FAVORITES_DB_PATH", str(tmp_path / "fav.db"))
    created = client.post("/api/favorites", json={"label": "학원", "station": "가온"})
    assert created.status_code == 200
    fid = created.json()["id"]
    listed = client.get("/api/favorites").json()["favorites"]
    assert any(f["id"] == fid and f["label"] == "학원" for f in listed)
    deleted = client.delete(f"/api/favorites/{fid}")
    assert deleted.status_code == 200
    assert client.delete(f"/api/favorites/{fid}").status_code == 404


def test_recommend_requires_pair():
    resp = client.post("/api/routes/recommend", json={"engine": "auto"})
    assert resp.status_code == 400
