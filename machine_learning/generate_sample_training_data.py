"""Create demonstration training records for the optional ML pipeline.
Synthetic rows are used only to verify the workflow and UI integration.
Replace with validated historical data for research analysis.
"""
from __future__ import annotations
import csv
import random
from pathlib import Path

BASE = Path(__file__).resolve().parent
DATA_DIR = BASE / "data"
DATA_DIR.mkdir(exist_ok=True)
FEATURES = ["hazard_exposure", "vulnerability_score", "historical_incident_score", "preparedness_deficiency", "capacity_deficiency"]

def label(risk: float, preparedness_deficiency: float) -> str:
    if risk >= 75 and preparedness_deficiency >= 60:
        return "Immediate Action Required"
    if risk >= 50:
        return "High Priority Intervention"
    if risk >= 25:
        return "Improvement Recommended"
    return "Maintain and Monitor"

def main() -> None:
    random.seed(2026)
    rows = []
    for i in range(420):
        values = [round(random.uniform(0, 100), 2) for _ in FEATURES]
        h, v, incident, prep, capacity = values
        risk = round(h * 0.30 + v * 0.25 + incident * 0.20 + prep * 0.15 + capacity * 0.10, 2)
        rows.append([f"Synthetic Barangay {i+1}", *values, risk, label(risk, prep)])
    output = DATA_DIR / "training_features.csv"
    with output.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(["barangay", *FEATURES, "risk_score", "priority_level"])
        writer.writerows(rows)
    current = DATA_DIR / "current_barangay_features.csv"
    if not current.exists():
        with current.open("w", newline="", encoding="utf-8") as file:
            writer = csv.writer(file)
            writer.writerow(["barangay", "assessment_period_id", *FEATURES, "risk_score", "priority_level"])
            writer.writerow(["Bagbaguin", 1, 64, 35, 42, 48, 56, 49.75, "Improvement Recommended"])
            writer.writerow(["Balasing", 1, 80, 53, 60, 65, 70, 66.00, "High Priority Intervention"])
            writer.writerow(["Pulong Buhangin", 1, 62, 41, 28, 30, 44, 40.75, "Improvement Recommended"])
    print(f"Created demonstration training dataset: {output}")
    print(f"Current-feature template available at: {current}")
if __name__ == "__main__":
    main()
