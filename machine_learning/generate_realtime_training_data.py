"""Create demo data for near-real-time hazard signal detection.

The generated rows are synthetic placeholders. Replace the current-reading CSV
with official feeds or field sensors before using this workflow operationally.
"""
from __future__ import annotations

import csv
import random
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent
DATA_DIR = BASE / "data"
TRAINING_OUTPUT = DATA_DIR / "realtime_hazard_training.csv"
CURRENT_OUTPUT = DATA_DIR / "realtime_sensor_readings.csv"

BARANGAYS = [
    "Bagbaguin", "Balasing", "Buenavista", "Bulac", "Camangyanan", "Catmon",
    "Cay Pombo", "Caysio", "Guyong", "Lalakhan", "Mag-asawang Sapa",
    "Mahabang Parang", "Manggahan", "Parada", "Poblacion", "Pulong Buhangin",
    "San Gabriel", "San Jose Patag", "San Vicente", "Santa Clara",
    "Santa Cruz", "Silangan", "Tabing Bakod", "Tumana",
]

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

LABELS = [
    "Normal",
    "Flood Watch",
    "Flood Warning",
    "Severe Weather",
    "Fire/Smoke Alert",
    "Heat Stress Alert",
    "Earthquake Impact Check",
]


def clamp(value: float, lower: float, upper: float) -> float:
    return round(max(lower, min(upper, value)), 2)


def sample_row(rng: random.Random, label: str) -> list[float | int]:
    if label == "Flood Warning":
        values = [
            rng.uniform(35, 85), rng.uniform(140, 320), rng.uniform(3.4, 5.5),
            rng.uniform(18, 65), rng.uniform(25, 33), rng.uniform(29, 38),
            rng.uniform(0, 20), rng.uniform(0, 1.5), rng.randint(2, 8),
        ]
    elif label == "Flood Watch":
        values = [
            rng.uniform(18, 45), rng.uniform(70, 160), rng.uniform(2.0, 3.7),
            rng.uniform(10, 50), rng.uniform(24, 33), rng.uniform(28, 38),
            rng.uniform(0, 18), rng.uniform(0, 1.2), rng.randint(0, 4),
        ]
    elif label == "Severe Weather":
        values = [
            rng.uniform(8, 55), rng.uniform(45, 180), rng.uniform(0.6, 2.8),
            rng.uniform(65, 145), rng.uniform(23, 32), rng.uniform(27, 37),
            rng.uniform(0, 18), rng.uniform(0, 1.0), rng.randint(1, 6),
        ]
    elif label == "Fire/Smoke Alert":
        values = [
            rng.uniform(0, 15), rng.uniform(0, 45), rng.uniform(0.2, 1.7),
            rng.uniform(5, 45), rng.uniform(29, 40), rng.uniform(34, 45),
            rng.uniform(58, 100), rng.uniform(0, 0.8), rng.randint(1, 8),
        ]
    elif label == "Heat Stress Alert":
        values = [
            rng.uniform(0, 8), rng.uniform(0, 25), rng.uniform(0.1, 1.6),
            rng.uniform(0, 28), rng.uniform(35, 43), rng.uniform(42, 53),
            rng.uniform(0, 25), rng.uniform(0, 0.8), rng.randint(0, 4),
        ]
    elif label == "Earthquake Impact Check":
        values = [
            rng.uniform(0, 20), rng.uniform(0, 55), rng.uniform(0.2, 2.0),
            rng.uniform(0, 45), rng.uniform(24, 36), rng.uniform(27, 41),
            rng.uniform(0, 28), rng.uniform(4.0, 7.0), rng.randint(1, 7),
        ]
    else:
        values = [
            rng.uniform(0, 12), rng.uniform(0, 55), rng.uniform(0.2, 1.8),
            rng.uniform(0, 45), rng.uniform(24, 34), rng.uniform(27, 40),
            rng.uniform(0, 35), rng.uniform(0, 1.5), rng.randint(0, 2),
        ]

    return [
        clamp(values[0], 0, 120),
        clamp(values[1], 0, 400),
        clamp(values[2], 0, 8),
        clamp(values[3], 0, 180),
        clamp(values[4], 20, 48),
        clamp(values[5], 24, 58),
        clamp(values[6], 0, 100),
        clamp(values[7], 0, 10),
        int(values[8]),
    ]


def generate_training() -> None:
    rng = random.Random(20260615)
    rows = []
    for label in LABELS:
        count = 180 if label == "Normal" else 130
        for _ in range(count):
            rows.append([rng.choice(BARANGAYS), *sample_row(rng, label), label])
    rng.shuffle(rows)

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with TRAINING_OUTPUT.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["barangay", *FEATURES, "hazard_signal"])
        writer.writerows(rows)


def generate_current_readings() -> None:
    observed_at = datetime.now().isoformat(timespec="seconds")
    demo_labels = [
        "Flood Watch", "Flood Warning", "Normal", "Normal", "Flood Watch", "Normal",
        "Flood Warning", "Fire/Smoke Alert", "Normal", "Flood Watch", "Flood Warning",
        "Normal", "Severe Weather", "Normal", "Heat Stress Alert", "Flood Warning",
        "Flood Watch", "Severe Weather", "Normal", "Normal", "Flood Watch", "Normal",
        "Flood Watch", "Severe Weather",
    ]
    rng = random.Random(20260616)
    rows = []
    for barangay, label in zip(BARANGAYS, demo_labels):
        rows.append([barangay, observed_at, *sample_row(rng, label)])

    with CURRENT_OUTPUT.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["barangay", "observed_at", *FEATURES])
        writer.writerows(rows)


def main() -> None:
    generate_training()
    generate_current_readings()
    print(f"Realtime training dataset created: {TRAINING_OUTPUT}")
    print(f"Realtime current-reading sample created: {CURRENT_OUTPUT}")


if __name__ == "__main__":
    main()
