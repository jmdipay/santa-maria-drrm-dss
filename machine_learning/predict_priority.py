"""Generate website-readable priority predictions using the trained ML model."""
from __future__ import annotations
import json
from datetime import datetime
from pathlib import Path
import joblib
import pandas as pd

BASE = Path(__file__).resolve().parent
INPUT = BASE / "data" / "current_barangay_features.csv"
MODEL = BASE / "models" / "risk_priority_model.joblib"
OUTPUT = BASE.parent / "public" / "data" / "ml_predictions.json"
FEATURES = ["hazard_exposure", "vulnerability_score", "historical_incident_score", "preparedness_deficiency", "capacity_deficiency"]

def main() -> None:
    if not MODEL.exists():
        raise FileNotFoundError("No model found. Run train_model.py first.")
    if not INPUT.exists():
        raise FileNotFoundError("Export current features from the PHP dashboard and save the CSV into machine_learning/data/.")
    data = pd.read_csv(INPUT)
    missing = [column for column in FEATURES + ["barangay"] if column not in data.columns]
    if missing:
        raise ValueError(f"Input file is missing required columns: {missing}")
    model = joblib.load(MODEL)
    x = data[FEATURES].fillna(0)
    predicted = model.predict(x)
    probabilities = model.predict_proba(x)
    results = []
    for idx, priority in enumerate(predicted):
        confidence = max(probabilities[idx]) * 100
        results.append({
            "barangay": str(data.iloc[idx]["barangay"]),
            "predicted_priority": str(priority),
            "confidence_percent": round(float(confidence), 2),
            "features": {feature: round(float(data.iloc[idx][feature]), 2) for feature in FEATURES}
        })
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "model_type": "RandomForestClassifier",
        "disclaimer": "Supplementary decision-support output only; verify using official validated records and authorized emergency guidance.",
        "predictions": results
    }
    temp_output = OUTPUT.with_suffix(".json.tmp")
    temp_output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    temp_output.replace(OUTPUT)
    print(f"Prediction output generated: {OUTPUT}")
if __name__ == "__main__":
    main()
