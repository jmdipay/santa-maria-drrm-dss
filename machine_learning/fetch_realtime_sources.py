"""Build realtime detector readings from official and local field sources.

Sources supported:
- PAGASA TenDay/current-style JSON endpoint, configurable by environment.
- PHIVOLCS latest-earthquake page or configured JSON feed.
- MDRRMO local field reports CSV.

Some official services may require agency-approved access tokens or may change
their page structure. This script records source status and keeps the detector
running with the data that is available.
"""
from __future__ import annotations

import csv
import gzip
import json
import os
import re
from datetime import datetime
from html import unescape
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
DATA_DIR = BASE / "data"
OUTPUT_CSV = DATA_DIR / "realtime_sensor_readings.csv"
FIELD_REPORTS = DATA_DIR / "mdrrmo_field_reports.csv"
SOURCE_STATUS = ROOT / "public" / "data" / "realtime_source_status.json"
CAMERA_ALERTS = ROOT / "public" / "data" / "camera_disaster_alerts.json"

PAGASA_TENDAY_URL = os.getenv("PAGASA_TENDAY_URL", "https://tenday.pagasa.dost.gov.ph/api/v1/tenday/current")
PAGASA_TOKEN = os.getenv("PAGASA_TOKEN", "")
PAGASA_RAINFALL_FORECAST_URL = os.getenv(
    "PAGASA_RAINFALL_FORECAST_URL",
    "https://portal.georisk.gov.ph/arcgis/rest/services/PAGASA/Rainfall_Forecast/MapServer",
)
PHIVOLCS_URL = os.getenv("PHIVOLCS_EARTHQUAKE_URL", "https://www.phivolcs.dost.gov.ph/earthquake-information/")

BARANGAYS = [
    "Bagbaguin", "Balasing", "Buenavista", "Bulac", "Camangyanan", "Catmon",
    "Cay Pombo", "Caysio", "Guyong", "Lalakhan", "Mag-asawang Sapa",
    "Mahabang Parang", "Manggahan", "Parada", "Poblacion", "Pulong Buhangin",
    "San Gabriel", "San Jose Patag", "San Vicente", "Santa Clara",
    "Santa Cruz", "Silangan", "Tabing Bakod", "Tumana",
]

BARANGAY_POINTS = {
    barangay: (14.8000000 + ((index + 1) * 0.0020000), 120.9300000 + ((index + 1) * 0.0020000))
    for index, barangay in enumerate(BARANGAYS)
}

FEATURES = [
    "rainfall_mm_1h",
    "rainfall_mm_24h",
    "water_level_m",
    "wind_speed_kph",
    "temperature_c",
    "heat_index_c",
    "smoke_index",
    "ground_shaking_intensity",
    "incident_reports",
]


def blank_readings() -> dict[str, dict[str, Any]]:
    now = datetime.now().isoformat(timespec="seconds")
    return {
        barangay: {
            "barangay": barangay,
            "observed_at": now,
            **{feature: 0.0 for feature in FEATURES},
            "temperature_c": 30.0,
            "heat_index_c": 34.0,
        }
        for barangay in BARANGAYS
    }


def fetch_url(url: str, params: dict[str, str] | None = None) -> bytes:
    if params:
        separator = "&" if "?" in url else "?"
        url = f"{url}{separator}{urlencode(params)}"
    request = Request(
        url,
        headers={
            "User-Agent": "SM-DRRM-DSS/1.0 (+local decision-support project)",
            "Accept": "application/json,text/html;q=0.9,*/*;q=0.8",
            "Accept-Encoding": "gzip",
        },
    )
    with urlopen(request, timeout=25) as response:
        data = response.read()
        if response.headers.get("Content-Encoding", "").lower() == "gzip" or data[:2] == b"\x1f\x8b":
            data = gzip.decompress(data)
        return data


def text_from_html(html: str) -> str:
    without_scripts = re.sub(r"(?is)<(script|style).*?</\1>", " ", html)
    without_tags = re.sub(r"(?s)<[^>]+>", " ", without_scripts)
    return re.sub(r"\s+", " ", unescape(without_tags)).strip()


def flatten_values(value: Any) -> list[Any]:
    if isinstance(value, dict):
        items = []
        for child in value.values():
            items.extend(flatten_values(child))
        return items
    if isinstance(value, list):
        items = []
        for child in value:
            items.extend(flatten_values(child))
        return items
    return [value]


def classify_weather_text(text: str) -> dict[str, float]:
    lowered = text.lower()
    reading = {feature: 0.0 for feature in FEATURES}
    reading["temperature_c"] = 30.0
    reading["heat_index_c"] = 34.0

    if any(term in lowered for term in ["heavy rain", "intense rain", "torrential", "monsoon", "habagat"]):
        reading["rainfall_mm_1h"] = 30.0
        reading["rainfall_mm_24h"] = 120.0
        reading["water_level_m"] = 2.7
    elif any(term in lowered for term in ["rain", "thunderstorm", "shower"]):
        reading["rainfall_mm_1h"] = 12.0
        reading["rainfall_mm_24h"] = 55.0
        reading["water_level_m"] = 1.5

    if any(term in lowered for term in ["typhoon", "tropical cyclone", "storm warning", "gale"]):
        reading["wind_speed_kph"] = 85.0
        reading["rainfall_mm_24h"] = max(reading["rainfall_mm_24h"], 100.0)
    elif "wind" in lowered:
        reading["wind_speed_kph"] = 45.0

    if any(term in lowered for term in ["heat index", "danger", "extreme caution", "hot"]):
        reading["temperature_c"] = 36.0
        reading["heat_index_c"] = 43.0

    return reading


def rainfall_reading_from_mm(rainfall_mm: float) -> dict[str, float]:
    rainfall_mm = max(0.0, rainfall_mm)
    return {
        "rainfall_mm_1h": round(min(85.0, rainfall_mm * 0.22), 2),
        "rainfall_mm_24h": round(min(320.0, rainfall_mm), 2),
        "water_level_m": round(min(5.0, 0.6 + (rainfall_mm / 45.0)), 2),
        "wind_speed_kph": 0.0,
        "temperature_c": 30.0,
        "heat_index_c": 34.0,
        "smoke_index": 0.0,
        "ground_shaking_intensity": 0.0,
        "incident_reports": 0.0,
    }


def merge_max(base: dict[str, Any], incoming: dict[str, Any], observed_at: str | None = None) -> None:
    if observed_at:
        base["observed_at"] = observed_at
    for feature in FEATURES:
        if feature in incoming:
            base[feature] = max(float(base.get(feature, 0) or 0), float(incoming.get(feature, 0) or 0))


def apply_pagasa(readings: dict[str, dict[str, Any]], status: list[dict[str, str]]) -> None:
    params = {"token": PAGASA_TOKEN} if PAGASA_TOKEN else None
    tenday_error = ""
    try:
        raw = fetch_url(PAGASA_TENDAY_URL, params)
        payload = json.loads(raw.decode("utf-8", errors="replace"))
    except HTTPError as exc:
        tenday_error = f"TenDay HTTP {exc.code}"
    except (URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
        tenday_error = str(exc)
    else:
        values = flatten_values(payload)
        text = " ".join(str(value) for value in values)
        santa_maria_text = text if any(term in text.lower() for term in ["santa maria", "bulacan", "central luzon"]) else text[:3000]
        weather_reading = classify_weather_text(santa_maria_text)
        now = datetime.now().isoformat(timespec="seconds")
        for barangay in readings.values():
            merge_max(barangay, weather_reading, now)

        status.append({
            "source": "PAGASA",
            "status": "ok",
            "detail": "TenDay current weather data was ingested and mapped to detector weather indicators.",
            "url": PAGASA_TENDAY_URL,
        })
        return

    rainfall_values = []
    for barangay, (latitude, longitude) in BARANGAY_POINTS.items():
        params = {
            "geometry": f"{longitude},{latitude}",
            "geometryType": "esriGeometryPoint",
            "sr": "4326",
            "layers": "all",
            "mapExtent": "120.7,14.5,121.2,15.1",
            "imageDisplay": "800,600,96",
            "tolerance": "3",
            "returnGeometry": "false",
            "f": "pjson",
        }
        try:
            raw = fetch_url(f"{PAGASA_RAINFALL_FORECAST_URL}/identify", params)
            payload = json.loads(raw.decode("utf-8", errors="replace"))
            attributes = (payload.get("results") or [{}])[0].get("attributes", {})
            rainfall = float(attributes.get("Classify.Pixel Value", 0) or 0)
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, OSError, ValueError, IndexError) as exc:
            tenday_error = tenday_error or str(exc)
            continue

        rainfall_values.append(rainfall)
        merge_max(readings[barangay], rainfall_reading_from_mm(rainfall), datetime.now().isoformat(timespec="seconds"))

    if rainfall_values:
        status.append({
            "source": "PAGASA",
            "status": "ok",
            "detail": f"TenDay unavailable ({tenday_error}); used public GeoRiskPH PAGASA Rainfall Forecast service for {len(rainfall_values)} barangay point(s).",
            "url": PAGASA_RAINFALL_FORECAST_URL,
        })
    else:
        status.append({
            "source": "PAGASA",
            "status": "unavailable",
            "detail": f"{tenday_error}. Set PAGASA_TOKEN/PAGASA_TENDAY_URL, or verify PAGASA_RAINFALL_FORECAST_URL.",
            "url": PAGASA_TENDAY_URL,
        })


def apply_phivolcs(readings: dict[str, dict[str, Any]], status: list[dict[str, str]]) -> None:
    try:
        raw = fetch_url(PHIVOLCS_URL)
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        status.append({
            "source": "PHIVOLCS",
            "status": "unavailable",
            "detail": str(exc),
            "url": PHIVOLCS_URL,
        })
        return

    decoded = raw.decode("utf-8", errors="replace")
    try:
        payload = json.loads(decoded)
        text = " ".join(str(value) for value in flatten_values(payload))
    except json.JSONDecodeError:
        text = text_from_html(decoded)

    magnitudes = [float(match) for match in re.findall(r"(?:Magnitude|Mag(?:\\.|nitude)?|M)\\s*[:=]?\\s*([0-9]+(?:\\.[0-9]+)?)", text, flags=re.I)]
    max_mag = max(magnitudes) if magnitudes else 0.0
    location_relevant = any(term in text.lower() for term in ["bulacan", "central luzon", "ncr", "luzon", "philippines"])

    if max_mag >= 4.0 and location_relevant:
        shaking = min(7.0, max(4.0, max_mag))
        now = datetime.now().isoformat(timespec="seconds")
        for barangay in readings.values():
            merge_max(barangay, {"ground_shaking_intensity": shaking, "incident_reports": 1}, now)
        detail = f"Detected earthquake bulletin text with maximum parsed magnitude M{max_mag:g}."
    else:
        detail = "PHIVOLCS source reached, but no locally relevant M4+ signal was parsed."

    status.append({
        "source": "PHIVOLCS",
        "status": "ok",
        "detail": detail,
        "url": PHIVOLCS_URL,
    })


def ensure_sample_field_reports() -> None:
    if FIELD_REPORTS.exists():
        return
    now = datetime.now().isoformat(timespec="seconds")
    rows = [
        ["Balasing", now, "flood", 3, 42, 150, 3.8, 40, 32, 37, 0, 0, "Creek level rising; barangay team monitoring."],
        ["Pulong Buhangin", now, "flood", 3, 36, 130, 3.5, 45, 31, 36, 0, 0, "Low-lying area reports ankle-to-knee flooding."],
        ["Caysio", now, "smoke", 2, 0, 0, 0.8, 12, 35, 42, 78, 0, "Smoke report near residential block; responders verifying."],
        ["Poblacion", now, "heat", 2, 0, 0, 0.5, 10, 37, 45, 0, 0, "Heat index concern reported by health station."],
    ]
    FIELD_REPORTS.parent.mkdir(parents=True, exist_ok=True)
    with FIELD_REPORTS.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow([
            "barangay", "observed_at", "report_type", "severity", "rainfall_mm_1h",
            "rainfall_mm_24h", "water_level_m", "wind_speed_kph", "temperature_c",
            "heat_index_c", "smoke_index", "ground_shaking_intensity", "notes",
        ])
        writer.writerows(rows)


def apply_mdrrmo_field_reports(readings: dict[str, dict[str, Any]], status: list[dict[str, str]]) -> None:
    ensure_sample_field_reports()
    count = 0
    try:
        with FIELD_REPORTS.open("r", newline="", encoding="utf-8") as handle:
            for row in csv.DictReader(handle):
                barangay = (row.get("barangay") or "").strip()
                if barangay not in readings:
                    continue
                incoming = {}
                for feature in FEATURES:
                    try:
                        incoming[feature] = float(row.get(feature, 0) or 0)
                    except ValueError:
                        incoming[feature] = 0.0
                incoming["incident_reports"] = max(float(incoming.get("incident_reports", 0)), 1.0)
                merge_max(readings[barangay], incoming, row.get("observed_at") or None)
                count += 1
    except OSError as exc:
        status.append({
            "source": "MDRRMO Field Reports",
            "status": "unavailable",
            "detail": str(exc),
            "url": str(FIELD_REPORTS),
        })
        return

    status.append({
        "source": "MDRRMO Field Reports",
        "status": "ok",
        "detail": f"Ingested {count} local field-report row(s).",
        "url": str(FIELD_REPORTS),
    })


def apply_camera_visual_alerts(readings: dict[str, dict[str, Any]], status: list[dict[str, str]]) -> None:
    if not CAMERA_ALERTS.exists():
        status.append({
            "source": "Camera Visual Detection",
            "status": "unavailable",
            "detail": "No camera detection output yet. Run detect_camera_disasters.py or run_camera_detector.bat.",
            "url": str(CAMERA_ALERTS),
        })
        return

    try:
        payload = json.loads(CAMERA_ALERTS.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        status.append({
            "source": "Camera Visual Detection",
            "status": "unavailable",
            "detail": str(exc),
            "url": str(CAMERA_ALERTS),
        })
        return

    rows = payload.get("readings") or payload.get("alerts") or []
    count = 0
    for row in rows:
        if not isinstance(row, dict):
            continue
        barangay = (row.get("barangay") or "").strip()
        if barangay not in readings:
            barangay = BARANGAYS[0]
        features = row.get("features") or {}
        incoming = {}
        for feature in FEATURES:
            try:
                incoming[feature] = float(features.get(feature, 0) or 0)
            except (TypeError, ValueError):
                incoming[feature] = 0.0
        if (row.get("hazard_signal") or "Normal") != "Normal":
            incoming["incident_reports"] = max(incoming.get("incident_reports", 0.0), 1.0)
        merge_max(readings[barangay], incoming, row.get("observed_at") or payload.get("generated_at"))
        count += 1

    status.append({
        "source": "Camera Visual Detection",
        "status": "ok",
        "detail": f"Ingested {count} camera visual reading(s).",
        "url": str(CAMERA_ALERTS),
    })


def write_outputs(readings: dict[str, dict[str, Any]], status: list[dict[str, str]]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with OUTPUT_CSV.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=["barangay", "observed_at", *FEATURES])
        writer.writeheader()
        for barangay in BARANGAYS:
            row = readings[barangay]
            writer.writerow({key: row.get(key, "") for key in ["barangay", "observed_at", *FEATURES]})

    SOURCE_STATUS.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "output_csv": str(OUTPUT_CSV),
        "sources": status,
        "disclaimer": "Source ingestion is best-effort. Verify official warnings and field reports before public action.",
    }
    temp_output = SOURCE_STATUS.with_suffix(".json.tmp")
    temp_output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    temp_output.replace(SOURCE_STATUS)


def main() -> None:
    readings = blank_readings()
    status: list[dict[str, str]] = []
    apply_pagasa(readings, status)
    apply_phivolcs(readings, status)
    apply_mdrrmo_field_reports(readings, status)
    apply_camera_visual_alerts(readings, status)
    write_outputs(readings, status)

    ok_count = sum(1 for item in status if item["status"] == "ok")
    print(f"Realtime source readings exported: {OUTPUT_CSV}")
    print(f"Source status exported: {SOURCE_STATUS}")
    print(f"Sources available: {ok_count}/{len(status)}")


if __name__ == "__main__":
    main()
