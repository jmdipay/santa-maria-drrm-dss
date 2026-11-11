"""Generate near-real-time hazard alerts from current observation readings.

This is a decision-support detector. It flags hazardous signals from current
readings; it does not replace official MDRRMO, PAGASA, PHIVOLCS, BFP, or sensor
network advisories.
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import datetime
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

BASE = Path(__file__).resolve().parent
DEFAULT_INPUT = BASE / "data" / "realtime_sensor_readings.csv"
MODEL_PATH = BASE / "models" / "realtime_disaster_detector.joblib"
OUTPUT = BASE.parent / "public" / "data" / "realtime_disaster_alerts.json"
SOURCE_STATUS = BASE.parent / "public" / "data" / "realtime_source_status.json"

ACTION_MAP = {
    "Flood Warning": "Activate flood monitoring, check evacuation readiness, and verify official MDRRMO/PAGASA guidance.",
    "Flood Watch": "Increase monitoring of rainfall, waterways, and flood-prone households.",
    "Severe Weather": "Monitor wind/rain updates, secure loose materials, and prepare advisory channels.",
    "Fire/Smoke Alert": "Verify smoke/fire report, alert responders, and check nearby vulnerable facilities.",
    "Heat Stress Alert": "Open heat-safety reminders, check vulnerable residents, and prepare hydration/cooling support.",
    "Earthquake Impact Check": "Check for shaking reports and inspect critical facilities. Earthquakes are detected after shaking, not predicted.",
    "Normal": "Continue routine monitoring.",
}


def severity_for(label: str, confidence: float, row: pd.Series) -> str:
    if label == "Normal":
        return "Low"
    if (
        label == "Flood Warning"
        or row.get("water_level_m", 0) >= 3.6
        or row.get("smoke_index", 0) >= 80
        or row.get("heat_index_c", 0) >= 45
        or row.get("ground_shaking_intensity", 0) >= 5
    ):
        return "Critical" if confidence >= 65 else "High"
    if confidence >= 70:
        return "High"
    return "Watch"


def primary_indicators(row: pd.Series) -> list[str]:
    indicators = []
    checks = [
        ("1h rainfall", "rainfall_mm_1h", "mm"),
        ("24h rainfall", "rainfall_mm_24h", "mm"),
        ("water level", "water_level_m", "m"),
        ("wind speed", "wind_speed_kph", "kph"),
        ("heat index", "heat_index_c", "C"),
        ("smoke index", "smoke_index", ""),
        ("shaking intensity", "ground_shaking_intensity", ""),
        ("field reports", "incident_reports", ""),
    ]
    for label, key, unit in checks:
        value = float(row.get(key, 0))
        threshold = {
            "rainfall_mm_1h": 18,
            "rainfall_mm_24h": 70,
            "water_level_m": 2.0,
            "wind_speed_kph": 60,
            "heat_index_c": 42,
            "smoke_index": 55,
            "ground_shaking_intensity": 4,
            "incident_reports": 2,
        }[key]
        if value >= threshold:
            suffix = f" {unit}" if unit else ""
            indicators.append(f"{label}: {value:g}{suffix}")
    return indicators[:4] or ["No major threshold exceeded"]


def load_model() -> dict[str, Any]:
    if not MODEL_PATH.exists():
        raise FileNotFoundError("No realtime detector found. Run train_realtime_detector.py first.")
    bundle = joblib.load(MODEL_PATH)
    if not isinstance(bundle, dict) or "model" not in bundle or "features" not in bundle:
        raise ValueError("Realtime detector file is invalid.")
    return bundle


def load_source_status() -> dict[str, Any]:
    if not SOURCE_STATUS.exists():
        return {}
    try:
        return json.loads(SOURCE_STATUS.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}


def run_once(input_path: Path) -> dict[str, Any]:
    bundle = load_model()
    features = list(bundle["features"])
    data = pd.read_csv(input_path)
    missing = [column for column in ["barangay", *features] if column not in data.columns]
    if missing:
        raise ValueError(f"Current readings are missing required columns: {missing}")

    observed_default = datetime.now().isoformat(timespec="seconds")
    x = data[features].fillna(0)
    model = bundle["model"]
    predicted = model.predict(x)
    probabilities = model.predict_proba(x)
    classes = list(model.classes_)

    readings = []
    alerts = []
    for index, label in enumerate(predicted):
        confidence = float(max(probabilities[index]) * 100)
        row = data.iloc[index]
        severity = severity_for(str(label), confidence, row)
        item = {
            "barangay": str(row["barangay"]),
            "observed_at": str(row.get("observed_at", observed_default) or observed_default),
            "hazard_signal": str(label),
            "severity": severity,
            "confidence_percent": round(confidence, 2),
            "recommended_action": ACTION_MAP.get(str(label), "Verify current readings and official advisories."),
            "primary_indicators": primary_indicators(row),
            "features": {
                feature: round(float(row.get(feature, 0)), 2)
                for feature in features
            },
            "class_probabilities": {
                str(class_name): round(float(probabilities[index][class_index] * 100), 2)
                for class_index, class_name in enumerate(classes)
            },
        }
        readings.append(item)
        if item["hazard_signal"] != "Normal":
            alerts.append(item)

    payload = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "model_type": bundle.get("model_type", "RandomForestClassifier"),
        "model_trained_at": bundle.get("trained_at", ""),
        "input_file": str(input_path),
        "source_note": "CSV observation feed. Replace with official API/sensor export for deployment.",
        "source_status": load_source_status(),
        "disclaimer": "Decision-support signal detection only. Verify with MDRRMO, PAGASA, PHIVOLCS, BFP, and validated field reports before warning or evacuation actions.",
        "summary": {
            "reading_count": len(readings),
            "active_alert_count": len(alerts),
            "critical_count": sum(1 for alert in alerts if alert["severity"] == "Critical"),
        },
        "alerts": alerts,
        "readings": readings,
    }

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temp_output = OUTPUT.with_suffix(".json.tmp")
    temp_output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    temp_output.replace(OUTPUT)
    return payload


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run realtime hazard signal detection.")
    parser.add_argument("--input", default=str(DEFAULT_INPUT), help="CSV file containing current observation readings.")
    parser.add_argument("--watch", action="store_true", help="Keep polling the input CSV and updating JSON output.")
    parser.add_argument("--interval", type=int, default=60, help="Polling interval in seconds when --watch is used. Minimum is 30.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    input_path = Path(args.input).resolve()
    interval = max(30, int(args.interval))

    while True:
        payload = run_once(input_path)
        print(
            f"{payload['generated_at']} - readings={payload['summary']['reading_count']} "
            f"alerts={payload['summary']['active_alert_count']} output={OUTPUT}"
        )
        if not args.watch:
            break
        time.sleep(interval)


if __name__ == "__main__":
    main()
