"""Train risk-priority classifier from a CSV dataset."""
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
DATASET = BASE / "data" / "training_features.csv"
MODEL_DIR = BASE / "models"
MODEL_DIR.mkdir(exist_ok=True)
FEATURES = ["hazard_exposure", "vulnerability_score", "historical_incident_score", "preparedness_deficiency", "capacity_deficiency"]
TARGET = "priority_level"

def main() -> None:
    if not DATASET.exists():
        raise FileNotFoundError("Run generate_sample_training_data.py first or place validated training_features.csv in data/.")
    data = pd.read_csv(DATASET)
    missing = [column for column in FEATURES + [TARGET] if column not in data.columns]
    if missing:
        raise ValueError(f"Dataset is missing required columns: {missing}")
    x = data[FEATURES].fillna(0)
    y = data[TARGET].astype(str)
    x_train, x_test, y_train, y_test = train_test_split(x, y, test_size=0.25, random_state=42, stratify=y)
    model = RandomForestClassifier(n_estimators=250, max_depth=10, random_state=42, class_weight="balanced")
    model.fit(x_train, y_train)
    predictions = model.predict(x_test)
    accuracy = float(accuracy_score(y_test, predictions))
    joblib.dump(model, MODEL_DIR / "risk_priority_model.joblib")
    report = {
        "trained_at": datetime.now().isoformat(timespec="seconds"),
        "dataset": str(DATASET.name),
        "records": int(len(data)),
        "features": FEATURES,
        "classes": [str(value) for value in model.classes_],
        "accuracy": round(accuracy, 4),
        "classification_report": classification_report(y_test, predictions, output_dict=True, zero_division=0),
        "confusion_matrix": confusion_matrix(y_test, predictions).tolist(),
        "feature_importance": {name: round(float(value), 5) for name, value in zip(FEATURES, model.feature_importances_)},
        "disclaimer": "Demonstration model only unless trained and evaluated using validated historical records."
    }
    (MODEL_DIR / "model_metrics.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Model saved to {MODEL_DIR / 'risk_priority_model.joblib'}")
    print(f"Test accuracy: {accuracy:.4f}")
if __name__ == "__main__":
    main()
