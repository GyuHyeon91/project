"""외부 API 클라이언트 (EXP-1A/1C, EXP-2, EXP-3).

공식 문서에서 확인한 엔드포인트와 파라미터만 사용합니다.
transport를 주입할 수 있어 테스트에서 실제 네트워크 없이 파싱을 검증합니다.
키가 없으면 호출 전에 명확한 오류를 냅니다. 실패를 성공으로 포장하지 않습니다.
"""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from . import config


class ClientError(RuntimeError):
    pass


def _default_transport(method: str, url: str, headers: dict, body: bytes | None, timeout: float = 15):
    req = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, resp.read()


class BaseClient:
    def __init__(self, transport=None):
        self.transport = transport or _default_transport

    def _request_json(self, method: str, url: str, headers: dict | None = None, body: bytes | None = None):
        try:
            status, raw = self.transport(method, url, headers or {}, body)
        except urllib.error.HTTPError as exc:
            snippet = ""
            try:
                snippet = exc.read().decode("utf-8", errors="ignore")[:200]
            except Exception:
                pass
            raise ClientError(f"HTTP {exc.code}: {snippet}") from exc
        except Exception as exc:  # 네트워크 오류 등
            raise ClientError(f"요청 실패: {exc}") from exc
        if status >= 400:
            raise ClientError(f"HTTP {status}: {url.split('?')[0]}")
        return json.loads(raw.decode("utf-8"))


class ODsayClient(BaseClient):
    """ODsay 대중교통 길찾기 API (공식 가이드 확인 완료).

    GET https://api.odsay.com/v1/api/searchPubTransPathT
    필수: SX, SY, EX, EY, apiKey
    """

    BASE = "https://api.odsay.com/v1/api/searchPubTransPathT"

    def __init__(self, api_key: str = "", transport=None):
        super().__init__(transport)
        self.api_key = api_key or config.get("ODSAY_API_KEY")

    @property
    def enabled(self) -> bool:
        return bool(self.api_key)

    def get_routes(self, sx: float, sy: float, ex: float, ey: float, opt: int = 0, search_path_type: int = 0) -> list[dict]:
        if not self.enabled:
            raise ClientError("ODsay API 키가 없습니다. .env의 ODSAY_API_KEY를 확인하세요.")
        params = {
            "SX": sx, "SY": sy, "EX": ex, "EY": ey,
            "OPT": opt, "SearchPathType": search_path_type,
            "apiKey": self.api_key,
        }
        url = self.BASE + "?" + urllib.parse.urlencode(params)
        # URI 플랫폼 키는 등록된 서비스 URI를 Referer로 보내야 인증됩니다.
        # 배포 도메인이 바뀌면 .env의 ODSAY_REFERER를 실제 서비스 주소로 바꾸세요.
        referer = config.get("ODSAY_REFERER", "http://127.0.0.1:8000/")
        data = self._request_json("GET", url, headers={"Referer": referer})
        top_error = data.get("error")
        if top_error:
            first = top_error[0] if isinstance(top_error, list) and top_error else top_error
            if isinstance(first, dict):
                raise ClientError(f"ODsay 오류 {first.get('code')}: {first.get('message')}")
            raise ClientError(f"ODsay 오류: {first}")
        result = data.get("result") or {}
        if "error" in result:
            err = result["error"]
            raise ClientError(f"ODsay 오류 {err.get('code')}: {err.get('message')}")
        routes = []
        for path in result.get("path") or []:
            info = path.get("info") or {}
            stations: list[str] = []
            lines: list[str] = []
            modes: list[str] = []
            segments: list[dict] = []
            for sub in path.get("subPath") or []:
                ttype = sub.get("trafficType")
                modes.append({1: "SUBWAY", 2: "BUS", 3: "WALK"}.get(ttype, str(ttype)))
                for lane in sub.get("lane") or []:
                    name = lane.get("name")
                    if name and name not in lines:
                        lines.append(name)
                sub_stations: list[str] = []
                for st in (sub.get("passStopList") or {}).get("stations") or []:
                    name = st.get("stationName")
                    if name:
                        sub_stations.append(name)
                    if name and name not in stations:
                        stations.append(name)
                dist_m = sub.get("distance") or 0
                segments.append({
                    "mode": {1: "SUBWAY", 2: "BUS", 3: "WALK"}.get(sub.get("trafficType"), str(sub.get("trafficType"))),
                    "line": (sub.get("lane") or [{}])[0].get("name") if sub.get("lane") else "",
                    "from": sub.get("startName") or (sub_stations[0] if sub_stations else ""),
                    "to": sub.get("endName") or (sub_stations[-1] if sub_stations else ""),
                    "stations": sub_stations,
                    "time_min": sub.get("sectionTime"),
                    "distance_km": round(dist_m / 1000, 2) if dist_m else None,
                })
            total_walk_m = info.get("totalWalk") or 0
            routes.append({
                "source": "odsay",
                "total_time_min": info.get("totalTime"),
                "transfers": (info.get("subwayTransitCount") or 0) + (info.get("busTransitCount") or 0),
                "walk_min": round(total_walk_m / 75) if total_walk_m else 0,
                "fare": info.get("payment"),
                "stations": stations,
                "lines": lines,
                "modes": modes,
                "segments": segments,
                "distance_km": round(sum(s["distance_km"] or 0 for s in segments), 2) if segments else None,
            })
        return routes


class TMAPClient(BaseClient):
    """TMAP 대중교통 API (공식 문서 확인 완료).

    POST https://apis.openapi.sk.com/transit/routes
    헤더: appKey, Accept: application/json
    """

    BASE = "https://apis.openapi.sk.com/transit/routes"

    def __init__(self, app_key: str = "", transport=None):
        super().__init__(transport)
        self.app_key = app_key or config.get("TMAP_APP_KEY")

    @property
    def enabled(self) -> bool:
        return bool(self.app_key)

    def get_routes(self, sx: float, sy: float, ex: float, ey: float, count: int = 10) -> list[dict]:
        if not self.enabled:
            raise ClientError("TMAP 앱 키가 없습니다. .env의 TMAP_APP_KEY를 확인하세요.")
        body = json.dumps({
            "startX": str(sx), "startY": str(sy), "endX": str(ex), "endY": str(ey),
            "count": count, "lang": 0, "format": "json",
        }).encode("utf-8")
        data = self._request_json(
            "POST", self.BASE,
            headers={"appKey": self.app_key, "Accept": "application/json", "Content-Type": "application/json"},
            body=body,
        )
        itineraries = (((data.get("metaData") or {}).get("plan") or {}).get("itineraries") or [])
        routes = []
        for itin in itineraries:
            stations: list[str] = []
            lines: list[str] = []
            modes: list[str] = []
            segments: list[dict] = []
            for leg in itin.get("legs") or []:
                mode = leg.get("mode")
                if mode and mode not in modes:
                    modes.append(mode)
                route = leg.get("route")
                if route and route not in lines:
                    lines.append(route)
                pass_list = leg.get("passStopList") or {}
                stop_list = pass_list.get("stationList") or pass_list.get("stations") or []
                sub_stations: list[str] = []
                for st in stop_list:
                    name = st.get("stationName")
                    if name:
                        sub_stations.append(name)
                    if name and name not in stations:
                        stations.append(name)
                dist_m = leg.get("distance") or 0
                segments.append({
                    "mode": leg.get("mode") or "",
                    "line": leg.get("route") or "",
                    "from": (leg.get("start") or {}).get("name") or (sub_stations[0] if sub_stations else ""),
                    "to": (leg.get("end") or {}).get("name") or (sub_stations[-1] if sub_stations else ""),
                    "stations": sub_stations,
                    "time_min": round((leg.get("sectionTime") or 0) / 60),
                    "distance_km": round(dist_m / 1000, 2) if dist_m else None,
                })
            fare = (((itin.get("fare") or {}).get("regular") or {}).get("totalFare"))
            routes.append({
                "source": "tmap",
                "total_time_min": round((itin.get("totalTime") or 0) / 60),
                "transfers": itin.get("transferCount") or 0,
                "walk_min": round((itin.get("totalWalkTime") or 0) / 60),
                "fare": fare,
                "stations": stations,
                "lines": lines,
                "modes": modes,
                "segments": segments,
                "distance_km": round(sum(s["distance_km"] or 0 for s in segments), 2) if segments else None,
            })
        return routes


class TMAPDrivingClient(BaseClient):
    """TMAP 자동차 경로안내 (택시 예상 시간/요금).

    POST https://apis.openapi.sk.com/tmap/routes?version=1
    totalValue=2 로 총 거리/시간/택시 예상요금만 받습니다.
    자동차 경로안내 상품은 대중교통 상품과 별도로 신청이 필요할 수 있습니다.
    """

    BASE = "https://apis.openapi.sk.com/tmap/routes"

    def __init__(self, app_key: str = "", transport=None):
        super().__init__(transport)
        self.app_key = app_key or config.get("TMAP_APP_KEY")

    @property
    def enabled(self) -> bool:
        return bool(self.app_key)

    def get_taxi_estimate(self, sx: float, sy: float, ex: float, ey: float) -> dict:
        if not self.enabled:
            raise ClientError("TMAP 앱 키가 없습니다. .env의 TMAP_APP_KEY를 확인하세요.")
        body = json.dumps({
            "startX": sx, "startY": sy, "endX": ex, "endY": ey,
            "reqCoordType": "WGS84GEO", "resCoordType": "WGS84GEO",
            "searchOption": 0, "totalValue": 2,
        }).encode("utf-8")
        data = self._request_json(
            "POST", self.BASE + "?version=1",
            headers={"appKey": self.app_key, "Accept": "application/json", "Content-Type": "application/json"},
            body=body,
        )
        found: dict = {}

        def walk(obj):
            if isinstance(obj, dict):
                for k, v in obj.items():
                    if k in ("totalDistance", "totalTime", "taxiFare", "totalFare") and k not in found:
                        found[k] = v
                    walk(v)
            elif isinstance(obj, list):
                for v in obj:
                    walk(v)

        walk(data)
        if "totalTime" not in found:
            raise ClientError(f"TMAP 자동차 경로 응답에서 시간 정보를 찾지 못했습니다: {list(data.keys())}")
        return {
            "source": "tmap_driving",
            "total_time_min": round((found.get("totalTime") or 0) / 60),
            "score_min": round((found.get("totalTime") or 0) / 60),
            "transfers": 0,
            "walk_min": 0,
            "fare_krw": found.get("taxiFare") or found.get("totalFare"),
            "distance_km": round((found.get("totalDistance") or 0) / 1000, 2),
            "stations": [],
            "lines": [],
            "modes": ["TAXI"],
            "segments": [{"mode": "TAXI", "line": "택시", "from": "출발지", "to": "목적지", "stations": []}],
            "note": "TMAP 자동차 경로 기준 택시 예상치입니다.",
        }


class BusPositionClient(BaseClient):
    """국토교통부 TAGO 버스 위치정보.

    노선번호 -> 노선ID 조회 후 노선별 버스 GPS 위치를 조회합니다.
    서울 도시코드 기본값은 11입니다. (TAGO 도시코드 목록 기준)
    """

    ROUTE_LIST_OP = "getRouteNoList"
    POS_OP = "getRouteAcctoBusLcList"

    def __init__(self, service_key: str = "", transport=None):
        super().__init__(transport)
        self.service_key = service_key or config.get("DATA_GO_KR_SERVICE_KEY")

    @property
    def enabled(self) -> bool:
        return bool(self.service_key)

    def _get_items(self, base: str, operation: str, params: dict) -> list[dict]:
        import os as _os

        op = _os.environ.get(f"BUS_{operation.upper()}_OP", operation)
        p = {"serviceKey": self.service_key, "_type": "json", "pageNo": 1, "numOfRows": 100, **params}
        url = f"https://apis.data.go.kr/1613000/{base}/{op}?" + urllib.parse.urlencode(p)
        data = self._request_json("GET", url)
        response = data.get("response") or {}
        header = response.get("header") or {}
        code = str(header.get("resultCode") or "")
        if code and code != "00":
            raise ClientError(f"TAGO 오류 {code}: {header.get('resultMsg')}")
        items = ((response.get("body") or {}).get("items") or {}).get("item") or []
        return items if isinstance(items, list) else [items]

    def resolve_route_id(self, route_no: str, city_code: str = "11") -> str:
        items = self._get_items(
            "BusRouteInfoInqireService", self.ROUTE_LIST_OP,
            {"cityCode": city_code, "routeNo": route_no},
        )
        if not items:
            raise ClientError(f"노선번호 {route_no}를 찾지 못했습니다.")
        return str(items[0].get("routeid") or items[0].get("routeId") or "")

    def get_bus_positions(self, route: str, city_code: str = "11") -> list[dict]:
        if not self.enabled:
            raise ClientError("공공데이터 서비스 키가 없습니다. .env의 DATA_GO_KR_SERVICE_KEY를 확인하세요.")
        route_id = route if len(route) > 6 and any(ch.isalpha() for ch in route) else self.resolve_route_id(route, city_code)
        items = self._get_items(
            "BusLcInfoInqireService", self.POS_OP,
            {"cityCode": city_code, "routeId": route_id},
        )
        positions = []
        for item in items:
            lat = item.get("gpslati")
            lng = item.get("gpslong")
            if lat is None or lng is None:
                continue
            positions.append({
                "mode": "BUS",
                "lat": float(lat),
                "lng": float(lng),
                "route": item.get("routenm") or route,
                "vehicle_no": item.get("vehicleno"),
                "station": item.get("nodenm"),
                "nodeord": item.get("nodeord"),
            })
        return positions


class NtceClient(BaseClient):
    """서울교통공사 지하철 알림정보 (공공데이터포털 15144070).

    GET https://apis.data.go.kr/B553766/ntce/getNtceList
    열차 지연, 사고, 무정차 등 이례상황 공지를 1분 간격으로 제공합니다.
    """

    BASE = "https://apis.data.go.kr/B553766/ntce/getNtceList"

    def __init__(self, service_key: str = "", transport=None):
        super().__init__(transport)
        self.service_key = service_key or config.get("DATA_GO_KR_SERVICE_KEY")

    @property
    def enabled(self) -> bool:
        return bool(self.service_key)

    def get_notices(self) -> list[dict]:
        if not self.enabled:
            raise ClientError("공공데이터 서비스 키가 없습니다.")
        params = {"serviceKey": self.service_key, "dataType": "JSON", "pageNo": 1, "numOfRows": 50}
        url = self.BASE + "?" + urllib.parse.urlencode(params)
        data = self._request_json("GET", url)
        response = data.get("response") or {}
        header = response.get("header") or {}
        code = str(header.get("resultCode") or "")
        if code and code != "00":
            raise ClientError(f"지하철 알림 오류 {code}: {header.get('resultMsg')}")
        items = ((response.get("body") or {}).get("items") or {}).get("item") or []
        if isinstance(items, dict):
            items = [items]
        notices = []
        for item in items:
            if not isinstance(item, dict):
                continue
            lines_raw = item.get("lineNmLst")
            if isinstance(lines_raw, list):
                lines = [str(x) for x in lines_raw]
            elif lines_raw:
                lines = [s.strip() for s in str(lines_raw).replace(";", ",").split(",") if s.strip()]
            else:
                lines = []
            codes_raw = item.get("stnSctnCdLst")
            if isinstance(codes_raw, list):
                codes = [str(x) for x in codes_raw]
            elif codes_raw:
                codes = [s.strip() for s in str(codes_raw).replace(";", ",").split(",") if s.strip()]
            else:
                codes = []
            notices.append({
                "source": "seoul_metro_ntce",
                "title": item.get("noftTtl"),
                "message": item.get("noftCn"),
                "type_code": item.get("noftSeCd"),
                "occurred_at": item.get("noftOcrnDt"),
                "started_at": item.get("xcseSitnBgngDt"),
                "ended_at": item.get("xcseSitnEndDt"),
                "lines": lines,
                "station_codes": codes,
                "nonstop": item.get("nonstopYn"),
                "direction": item.get("upbdnbSe"),
            })
        return notices


class KakaoLocalClient(BaseClient):
    """카카오 로컬 API: 키워드 장소 검색 + 주소 검색.

    GET https://dapi.kakao.com/v2/local/search/keyword.json?query=...
    GET https://dapi.kakao.com/v2/local/search/address.json?query=...
    헤더: Authorization: KakaoAK {REST API 키}
    """

    KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json"
    ADDRESS_URL = "https://dapi.kakao.com/v2/local/search/address.json"

    def __init__(self, api_key: str = "", transport=None):
        super().__init__(transport)
        self.api_key = api_key or config.get("KAKAO_REST_API_KEY")

    @property
    def enabled(self) -> bool:
        return bool(self.api_key)

    def _headers(self) -> dict:
        return {"Authorization": f"KakaoAK {self.api_key}"}

    def search_keyword(self, query: str) -> list[dict]:
        if not self.enabled:
            raise ClientError("카카오 REST API 키가 없습니다. .env의 KAKAO_REST_API_KEY를 확인하세요.")
        url = self.KEYWORD_URL + "?" + urllib.parse.urlencode({"query": query, "size": 10})
        data = self._request_json("GET", url, headers=self._headers())
        places = []
        for doc in data.get("documents") or []:
            places.append({
                "label": doc.get("place_name"),
                "address": doc.get("road_address_name") or doc.get("address_name"),
                "lat": float(doc["y"]) if doc.get("y") else None,
                "lng": float(doc["x"]) if doc.get("x") else None,
                "source": "kakao_keyword",
            })
        return [p for p in places if p["lat"] is not None and p["lng"] is not None]

    def search_address(self, query: str) -> list[dict]:
        if not self.enabled:
            raise ClientError("카카오 REST API 키가 없습니다. .env의 KAKAO_REST_API_KEY를 확인하세요.")
        url = self.ADDRESS_URL + "?" + urllib.parse.urlencode({"query": query, "size": 10})
        data = self._request_json("GET", url, headers=self._headers())
        places = []
        for doc in data.get("documents") or []:
            road = ((doc.get("road_address") or {}).get("address_name"))
            addr = ((doc.get("address") or {}).get("address_name"))
            places.append({
                "label": road or addr or query,
                "address": road or addr,
                "lat": float(doc["y"]) if doc.get("y") else None,
                "lng": float(doc["x"]) if doc.get("x") else None,
                "source": "kakao_address",
            })
        return [p for p in places if p["lat"] is not None and p["lng"] is not None]

    def search_places(self, query: str) -> list[dict]:
        """키워드 검색이 비면 주소 검색으로 대체합니다."""
        results = self.search_keyword(query)
        if results:
            return results
        return self.search_address(query)

    def search_nearby(self, query: str, lng: float, lat: float, radius: int = 2000) -> list[dict]:
        """중심 좌표 기준 반경 내 장소 검색 (버스정류장/택시승강장용)."""
        if not self.enabled:
            raise ClientError("카카오 REST API 키가 없습니다. .env의 KAKAO_REST_API_KEY를 확인하세요.")
        params = {"query": query, "x": lng, "y": lat, "radius": int(radius), "sort": "distance", "size": 15}
        url = self.KEYWORD_URL + "?" + urllib.parse.urlencode(params)
        data = self._request_json("GET", url, headers=self._headers())
        places = []
        for doc in data.get("documents") or []:
            places.append({
                "label": doc.get("place_name"),
                "address": doc.get("road_address_name") or doc.get("address_name"),
                "lat": float(doc["y"]) if doc.get("y") else None,
                "lng": float(doc["x"]) if doc.get("x") else None,
                "distance": int(doc["distance"]) if str(doc.get("distance") or "").isdigit() else None,
                "source": "kakao_keyword_nearby",
            })
        return [p for p in places if p["lat"] is not None and p["lng"] is not None]


class SeoulArrivalClient(BaseClient):
    """서울 열린데이터 실시간 지하철 도착정보.

    GET http://swopenAPI.seoul.go.kr/api/subway/{KEY}/json/realtimeStationArrival/0/15/{역명}
    """

    def __init__(self, api_key: str = "", transport=None):
        super().__init__(transport)
        self.api_key = api_key or config.get("SEOUL_SUBWAY_API_KEY")

    @property
    def enabled(self) -> bool:
        return bool(self.api_key)

    def get_arrivals(self, station: str, rows: int = 15) -> list[dict]:
        if not self.enabled:
            raise ClientError("서울 열린데이터 인증키가 없습니다. .env의 SEOUL_SUBWAY_API_KEY를 확인하세요.")
        encoded = urllib.parse.quote(station)
        url = (
            "http://swopenAPI.seoul.go.kr/api/subway/"
            f"{self.api_key}/json/realtimeStationArrival/0/{rows}/{encoded}"
        )
        data = self._request_json("GET", url)
        if str(data.get("code") or "").startswith("ERROR") or (data.get("status") or 0) >= 400:
            raise ClientError(f"서울 열린데이터 오류 {data.get('code')}: {data.get('message')}")
        payload = data.get("realtimeStationArrival") or {}
        code = str(payload.get("code") or "")
        if code and code not in ("INFO-000",):
            raise ClientError(f"서울 열린데이터 오류 {code}: {payload.get('message')}")
        arrivals = []
        for row in payload.get("row") or []:
            sec = row.get("barvlDt")
            arrivals.append({
                "station": row.get("statnNm"),
                "line": row.get("subwayId") or row.get("trainLineNm"),
                "destination": row.get("bstatnNm"),
                "arrival_sec": int(sec) if str(sec).isdigit() else None,
                "message": row.get("arvlMsg2"),
            })
        return arrivals


class SeoulPositionClient(BaseClient):
    """서울 열린데이터 실시간 열차위치정보.

    GET http://swopenAPI.seoul.go.kr/api/subway/{KEY}/json/realtimePosition/0/100/{호선명}
    """

    def __init__(self, api_key: str = "", transport=None):
        super().__init__(transport)
        self.api_key = api_key or config.get("SEOUL_SUBWAY_API_KEY")

    @property
    def enabled(self) -> bool:
        return bool(self.api_key)

    def get_positions(self, line_name: str) -> list[dict]:
        if not self.enabled:
            raise ClientError("서울 열린데이터 인증키가 없습니다. .env의 SEOUL_SUBWAY_API_KEY를 확인하세요.")
        encoded = urllib.parse.quote(line_name)
        url = (
            "http://swopenAPI.seoul.go.kr/api/subway/"
            f"{self.api_key}/json/realtimePosition/0/100/{encoded}"
        )
        data = self._request_json("GET", url)
        if str(data.get("code") or "").startswith("ERROR") or (data.get("status") or 0) >= 400:
            raise ClientError(f"서울 열린데이터 오류 {data.get('code')}: {data.get('message')}")
        payload = data.get("realtimePosition") or {}
        code = str(payload.get("code") or "")
        if code and code not in ("INFO-000",):
            raise ClientError(f"서울 열린데이터 오류 {code}: {payload.get('message')}")
        positions = []
        for row in payload.get("row") or []:
            positions.append({
                "line": line_name,
                "station": row.get("statnNm") or row.get("stationNm"),
                "train_no": row.get("trainNo"),
                "status": row.get("trainSttus"),
                "direction": row.get("updnLine"),
                "destination": row.get("lastStatnNm"),
            })
        return positions


def _find_items(payload) -> list:
    """공공데이터 응답에서 items 리스트를 찾습니다 (형식 차이 흡수)."""
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        if "items" in payload:
            items = payload["items"]
            if isinstance(items, list):
                return items
            if isinstance(items, dict):
                return items.get("item") or []
        for value in payload.values():
            found = _find_items(value)
            if found:
                return found
    return []


class CongestionClient(BaseClient):
    """서울교통공사 실시간 지하철 혼잡도 (공공데이터포털 15179296).

    공식 페이지에서 노선별 오퍼레이션명을 직접 확인하지 못해,
    오퍼레이션 이름은 환경변수로 바꿀 수 있게 했습니다. (PoC에서 확정 필요)
    """

    def __init__(self, service_key: str = "", transport=None, operations: dict[str, str] | None = None):
        super().__init__(transport)
        self.service_key = service_key or config.get("DATA_GO_KR_SERVICE_KEY")
        self.operations = operations or {
            "2": config.get("CONGESTION_OP_2", "getLine2"),
            "4": config.get("CONGESTION_OP_4", "getLine4"),
            "5": config.get("CONGESTION_OP_5", "getLine5"),
            "7": config.get("CONGESTION_OP_7", "getLine7"),
        }

    @property
    def enabled(self) -> bool:
        return bool(self.service_key)

    def get_congestion(self, line_number: str) -> dict:
        if not self.enabled:
            raise ClientError("공공데이터 서비스 키가 없습니다. .env의 DATA_GO_KR_SERVICE_KEY를 확인하세요.")
        operation = self.operations.get(str(line_number))
        if not operation:
            return {"line": str(line_number), "avg_congestion_rate": None, "note": "혼잡도 API 미제공 노선"}
        params = {"serviceKey": self.service_key, "pageNo": 1, "numOfRows": 100, "dataType": "JSON"}
        url = f"https://apis.data.go.kr/B553766/congestion/{operation}?" + urllib.parse.urlencode(params)
        data = self._request_json("GET", url)
        items = _find_items(data)
        rates: list[float] = []
        updated_at = None
        trains: list[dict] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            item_rates: list[float] = []
            grades: list[str] = []
            station = None
            next_station = None
            train_no = None
            for key, value in item.items():
                low = key.lower()
                if "congestion" in low and "rate" in low:
                    try:
                        rates.append(float(value))
                        item_rates.append(float(value))
                    except (TypeError, ValueError):
                        pass
                if "congestion" in low and ("grade" in low or "grd" in low or "등급" in key):
                    grades.append(str(value))
                if ("stn" in low or "역" in key) and isinstance(value, str):
                    if "nxt" in low or "next" in low or "다음" in key:
                        next_station = next_station or value
                    elif "cur" in low or "now" in low or "현재" in key:
                        station = station or value
                    elif station is None:
                        station = value
                if ("trn" in low or "train" in low or "열차" in key) and train_no is None and value:
                    train_no = str(value)
                if "regdt" in low or "updated" in key.lower() or "갱신" in key:
                    updated_at = updated_at or value
            if item_rates or station or next_station:
                trains.append({
                    "line": str(line_number),
                    "train_no": train_no,
                    "station": station,
                    "next_station": next_station,
                    "avg_rate": round(sum(item_rates) / len(item_rates), 1) if item_rates else None,
                    "car_grades": grades,
                })
        return {
            "line": str(line_number),
            "avg_congestion_rate": round(sum(rates) / len(rates), 1) if rates else None,
            "sample_count": len(rates),
            "updated_at": updated_at,
            "trains": trains,
        }

    def get_station_congestion(self, line_number: str, station: str) -> dict:
        """특정 역(현재역/다음역)에 있는 열차들의 혼잡도로 대기 혼잡을 추정합니다."""
        data = self.get_congestion(line_number)
        def norm(name):
            return str(name or "").replace("역", "").strip()
        target = norm(station)
        trains = [
            t for t in data.get("trains") or []
            if norm(t.get("station")) == target or norm(t.get("next_station")) == target
        ]
        rates = [t["avg_rate"] for t in trains if t.get("avg_rate") is not None]
        return {
            "line": str(line_number),
            "station": station,
            "avg_congestion_rate": round(sum(rates) / len(rates), 1) if rates else None,
            "trains": trains,
            "updated_at": data.get("updated_at"),
            "note": "도착 예정 열차의 칸 혼잡도 평균으로, 승강장 대기인원 추정치입니다.",
        }


class TrafficInfoClient(BaseClient):
    """국토교통부 교통소통정보 (공공데이터포털 15040463).

    제공 형태가 LINK라 실제 엔드포인트는 PoC에서 확정해야 합니다.
    TRAFFIC_INFO_BASE_URL이 설정됐을 때만 호출하고, 아니면 명확히 실패합니다.
    """

    def __init__(self, service_key: str = "", base_url: str = "", transport=None):
        super().__init__(transport)
        self.service_key = service_key or config.get("DATA_GO_KR_SERVICE_KEY")
        self.base_url = (base_url or config.get("TRAFFIC_INFO_BASE_URL")).rstrip("/")

    @property
    def enabled(self) -> bool:
        return bool(self.service_key and self.base_url)

    def get_speeds(self) -> dict[str, float]:
        """link_id -> 평균 속도(km/h) 맵을 반환합니다."""
        if not self.enabled:
            raise ClientError(
                "교통소통정보 엔드포인트(TRAFFIC_INFO_BASE_URL)가 설정되지 않았습니다. "
                "LINK 제공처를 PoC에서 확인한 뒤 설정하세요."
            )
        params = {"serviceKey": self.service_key, "dataType": "JSON", "pageNo": 1, "numOfRows": 1000}
        url = self.base_url + "?" + urllib.parse.urlencode(params)
        data = self._request_json("GET", url)
        speeds: dict[str, float] = {}
        for item in _find_items(data):
            if not isinstance(item, dict):
                continue
            link_id = None
            speed = None
            for key, value in item.items():
                low = key.lower()
                if link_id is None and ("link" in low or "구간id" in low or low == "id"):
                    link_id = str(value)
                if speed is None and ("spd" in low or "속도" in key or "velocity" in low):
                    try:
                        speed = float(value)
                    except (TypeError, ValueError):
                        pass
            if link_id and speed is not None:
                speeds[link_id] = speed
        return speeds


class BusArrivalClient(BaseClient):
    """서울시 버스 도착정보 (공공데이터버스 도착정보조회 서비스 형식).

    GET http://ws.bus.go.kr/api/rest/arrive/getArriveList?serviceKey=&arsId=
    arsId는 ODsay 정류장 검색 결과 등에서 확보합니다. 이 프로젝트에서는
    ars_id를 직접 아는 경우에만 사용합니다.
    """

    BASE = "http://ws.bus.go.kr/api/rest/arrive/getArriveList"

    def __init__(self, service_key: str = "", transport=None):
        super().__init__(transport)
        self.service_key = service_key or config.get("DATA_GO_KR_SERVICE_KEY")

    @property
    def enabled(self) -> bool:
        return bool(self.service_key)

    def get_arrivals(self, ars_id: str) -> list[dict]:
        if not self.enabled:
            raise ClientError("공공데이터 서비스 키가 없습니다. .env의 DATA_GO_KR_SERVICE_KEY를 확인하세요.")
        params = {"serviceKey": self.service_key, "arsId": ars_id}
        url = self.BASE + "?" + urllib.parse.urlencode(params)
        status, raw = self.transport("GET", url, {}, None)
        if status >= 400:
            raise ClientError(f"HTTP {status}")
        root = ET.fromstring(raw.decode("utf-8", errors="ignore"))
        arrivals = []
        for item in root.iter("itemList"):
            def text(tag):
                el = item.find(tag)
                return el.text.strip() if el is not None and el.text else None
            arrivals.append({
                "route": text("rtNm"),
                "first_message": text("arrmsg1"),
                "second_message": text("arrmsg2"),
            })
        return arrivals
