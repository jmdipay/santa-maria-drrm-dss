"""Train the near-real-time hazard signal classifier."""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import train_test_split

BASE = Path(__file__).resolve().parent
DATASET = BASE / "data" / "realtime_hazard_training.csv"
MODEL_DIR = BASE / "models"
MODEL_PATH = MODEL_DIR / "realtime_disaster_detector.joblib"
METRICS_PATH = MODEL_DIR / "realtime_detector_metrics.json"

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
TARGET = "hazard_signal"


def main() -> None:
    if not DATASET.exists():
        raise FileNotFoundError("Run generate_realtime_training_data.py first.")

    data = pd.read_csv(DATASET)
    missing = [column for column in FEATURES + [TARGET] if column not in data.columns]
    if missing:
        raise ValueError(f"Dataset is missing required columns: {missing}")

    x = data[FEATURES].fillna(0)
    y = data[TARGET].astype(str)
    x_train, x_test, y_train, y_test = train_test_split(
        x,
        y,
        test_size=0.25,
        random_state=42,
        stratify=y,
    )

    model = RandomForestClassifier(
        n_estimators=140,
        max_depth=9,
        min_samples_leaf=2,
        class_weight="balanced",
        random_state=42,
        n_jobs=1,
    )
    model.fit(x_train, y_train)

    predictions = model.predict(x_test)
    accuracy = float(accuracy_score(y_test, predictions))
    MODEL_DIR.mkdir(exist_ok=True)
    joblib.dump(
        {
            "model": model,
            "features": FEATURES,
            "trained_at": datetime.now().isoformat(timespec="seconds"),
            "model_type": "RandomForestClassifier",
        },
        MODEL_PATH,
    )

    metrics = {
        "trained_at": datetime.now().isoformat(timespec="seconds"),
        "dataset": DATASET.name,
        "records": int(len(data)),
        "features": FEATURES,
        "classes": [str(value) for value in model.classes_],
        "accuracy": round(accuracy, 4),
        "classification_report": classification_report(y_test, predictions, output_dict=True, zero_division=0),
        "confusion_matrix": confusion_matrix(y_test, predictions).tolist(),
        "feature_importance": {
            feature: round(float(value), 5)
            for feature, value in zip(FEATURES, model.feature_importances_)
        },
        "disclaimer": "Demo classifier only. Use validated official sensor/API data and expert review for operational deployment.",
    }
    METRICS_PATH.write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print(f"Realtime detector saved to {MODEL_PATH}")
    print(f"Test accuracy: {accuracy:.4f}")


if __name__ == "__main__":
    main()
