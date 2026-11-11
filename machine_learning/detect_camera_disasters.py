"""Detect visual hazard signals from a camera frame or snapshot.

This script is intentionally lightweight so it can work with a prototype camera.
It supports:
- USB webcam: --camera 0
- IP/RTSP/HTTP camera stream: --url rtsp://... or http://...
- Image snapshot: --image path/to/frame.jpg

The default detector uses explainable visual heuristics for fire-colored regions,
smoke/low-contrast haze, and flood/water-like coverage. If your prototype camera
already has a trained model/API, keep this output JSON schema and replace the
detect_visual_signals function with your model result.
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import datetime
from pathlib import Path
from typing import Any

import cv2
import numpy as np

BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
OUTPUT = ROOT / "public" / "data" / "camera_disaster_alerts.json"
SNAPSHOT_DIR = ROOT / "public" / "data" / "camera_frames"

DEFAULT_BARANGAY = "Camera Prototype Area"


def read_frame(args: argparse.Namespace) -> np.ndarray:
    if args.image:
        frame = cv2.imread(str(Path(args.image)))
        if frame is None:
            raise FileNotFoundError(f"Unable to read image: {args.image}")
        return frame

    source: int | str
    source = args.url if args.url else int(args.camera)
    capture = cv2.VideoCapture(source)
    if not capture.isOpened():
        raise RuntimeError(f"Unable to open camera source: {source}")

    frame = None
    for _ in range(max(1, args.warmup_frames)):
        ok, current = capture.read()
        if ok:
            frame = current
        time.sleep(0.03)
    capture.release()

    if frame is None:
        raise RuntimeError("Camera opened but did not return a frame.")
    return frame


def percent(mask: np.ndarray) -> float:
    return round(float(np.count_nonzero(mask) / mask.size * 100), 2)


def detect_visual_signals(frame: np.ndarray) -> dict[str, Any]:
    resized = cv2.resize(frame, (640, 360), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)

    hue, sat, val = cv2.split(hsv)
    fire_mask = (
        (((hue <= 25) | (hue >= 170)) & (sat >= 90) & (val >= 120))
        | ((hue >= 10) & (hue <= 38) & (sat >= 70) & (val >= 140))
    )
    smoke_mask = (sat <= 55) & (val >= 80) & (val <= 220)
    water_mask = (
        ((hue >= 85) & (hue <= 130) & (sat >= 35) & (val >= 45))
        | ((sat <= 45) & (val >= 55) & (val <= 170))
    )

    fire_pct = percent(fire_mask)
    smoke_pct = percent(smoke_mask)
    water_pct = percent(water_mask)
    brightness = round(float(np.mean(gray)), 2)
    contrast = round(float(np.std(gray)), 2)
    blur_score = round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 2)

    label = "Normal"
    severity = "Low"
    confidence = 70.0
    visual_indicators = [
        f"fire-color area: {fire_pct}%",
        f"smoke/haze area: {smoke_pct}%",
        f"water-like area: {water_pct}%",
        f"contrast: {contrast}",
    ]

    if fire_pct >= 1.4 and smoke_pct >= 8:
        label = "Fire/Smoke Alert"
        severity = "Critical" if fire_pct >= 3.2 or smoke_pct >= 25 else "High"
        confidence = min(98.0, 58.0 + fire_pct * 8.0 + smoke_pct * 0.7)
    elif smoke_pct >= 35 and contrast <= 42:
        label = "Smoke/Haze Alert"
        severity = "High"
        confidence = min(95.0, 55.0 + smoke_pct * 0.9)
    elif water_pct >= 45 and brightness <= 145:
        label = "Flood/Water Level Visual Alert"
        severity = "Critical" if water_pct >= 62 else "High"
        confidence = min(96.0, 50.0 + water_pct * 0.75)
    elif water_pct >= 32:
        label = "Flood Watch"
        severity = "Watch"
        confidence = min(88.0, 45.0 + water_pct * 0.8)

    return {
        "hazard_signal": label,
        "severity": severity,
        "confidence_percent": round(confidence, 2),
        "visual_metrics": {
            "fire_color_percent": fire_pct,
            "smoke_haze_percent": smoke_pct,
            "water_like_percent": water_pct,
            "brightness": brightness,
            "contrast": contrast,
            "blur_score": blur_score,
        },
        "visual_indicators": visual_indicators,
    }


def feature_reading_from_detection(detection: dict[str, Any]) -> dict[str, float]:
    metrics = detection["visual_metrics"]
    signal = detection["hazard_signal"]
    reading = {
        "rainfall_mm_1h": 0.0,
        "rainfall_mm_24h": 0.0,
        "water_level_m": 0.0,
        "wind_speed_kph": 0.0,
        "temperature_c": 30.0,
        "heat_index_c": 34.0,
        "smoke_index": 0.0,
        "ground_shaking_intensity": 0.0,
        "incident_reports": 1.0 if signal != "Normal" else 0.0,
    }

    if signal in {"Fire/Smoke Alert", "Smoke/Haze Alert"}:
        reading["smoke_index"] = min(100.0, metrics["smoke_haze_percent"] * 2.2 + metrics["fire_color_percent"] * 10)
        reading["heat_index_c"] = 42.0 if signal == "Fire/Smoke Alert" else 36.0
    elif signal in {"Flood/Water Level Visual Alert", "Flood Watch"}:
        reading["rainfall_mm_1h"] = 28.0 if signal == "Flood Watch" else 42.0
        reading["rainfall_mm_24h"] = 90.0 if signal == "Flood Watch" else 150.0
        reading["water_level_m"] = min(5.5, 1.0 + metrics["water_like_percent"] / 18.0)

    return {key: round(float(value), 2) for key, value in reading.items()}


def write_output(args: argparse.Namespace, detection: dict[str, Any], frame: np.ndarray) -> dict[str, Any]:
    observed_at = datetime.now().isoformat(timespec="seconds")
    snapshot_url = ""
    if args.save_frame:
        SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)
        snapshot_path = SNAPSHOT_DIR / "latest_camera_frame.jpg"
        cv2.imwrite(str(snapshot_path), frame)
        snapshot_url = "public/data/camera_frames/latest_camera_frame.jpg"

    camera_alert = {
        "camera_id": args.camera_id,
        "barangay": args.barangay,
        "observed_at": observed_at,
        "source": args.url or (args.image or f"camera:{args.camera}"),
        "snapshot_url": snapshot_url,
        "hazard_signal": detection["hazard_signal"],
        "severity": detection["severity"],
        "confidence_percent": detection["confidence_percent"],
        "visual_indicators": detection["visual_indicators"],
        "visual_metrics": detection["visual_metrics"],
        "features": feature_reading_from_detection(detection),
        "recommended_action": (
            "Verify the camera view, dispatch field confirmation, and check official advisories before public action."
            if detection["hazard_signal"] != "Normal"
            else "Continue routine camera monitoring."
        ),
    }

    payload = {
        "generated_at": observed_at,
        "camera_source": camera_alert["source"],
        "disclaimer": "Camera visual detection is decision-support only. Confirm with field responders and official sources before issuing warnings.",
        "alerts": [] if camera_alert["hazard_signal"] == "Normal" else [camera_alert],
        "readings": [camera_alert],
    }

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temp_output = OUTPUT.with_suffix(".json.tmp")
    temp_output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    temp_output.replace(OUTPUT)
    return payload


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Detect camera-based visual disaster signals.")
    parser.add_argument("--camera", default="0", help="USB camera index. Default: 0")
    parser.add_argument("--url", default="", help="RTSP/HTTP camera stream URL.")
    parser.add_argument("--image", default="", help="Image snapshot path for testing.")
    parser.add_argument("--barangay", default=DEFAULT_BARANGAY, help="Barangay/location represented by this camera.")
    parser.add_argument("--camera-id", default="prototype-camera-1", help="Camera identifier shown in output JSON.")
    parser.add_argument("--warmup-frames", type=int, default=8, help="Frames to skip before analysis.")
    parser.add_argument("--save-frame", action="store_true", help="Save latest frame to public/data/camera_frames/.")
    parser.add_argument("--watch", action="store_true", help="Keep polling the camera.")
    parser.add_argument("--interval", type=int, default=30, help="Polling interval in seconds when --watch is used. Minimum is 10.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    interval = max(10, int(args.interval))
    while True:
        frame = read_frame(args)
        detection = detect_visual_signals(frame)
        payload = write_output(args, detection, frame)
        print(
            f"{payload['generated_at']} - camera={args.camera_id} "
            f"signal={detection['hazard_signal']} confidence={detection['confidence_percent']}% output={OUTPUT}"
        )
        if not args.watch:
            break
        time.sleep(interval)


if __name__ == "__main__":
    main()
