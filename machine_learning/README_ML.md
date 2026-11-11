# Machine Learning Module: Risk-Priority Classification

This optional module supplements the PHP weighted decision-support scoring. It trains a classification model to categorize barangay intervention priority using validated numerical features.

## Input Features

| Field | Meaning |
|---|---|
| `hazard_exposure` | Normalized hazard exposure score, 0 to 100 |
| `vulnerability_score` | Vulnerability indicator, 0 to 100 |
| `historical_incident_score` | Historical incident indicator, 0 to 100 |
| `preparedness_deficiency` | 100 minus preparedness score |
| `capacity_deficiency` | Resource and evacuation capacity deficiency, 0 to 100 |

## Target Class

`priority_level`, with values such as:
- `Immediate Action Required`
- `High Priority Intervention`
- `Improvement Recommended`
- `Maintain and Monitor`

## How to Run on Windows/XAMPP

1. From the PHP Risk Analytics page, click **Export ML Features CSV**.
2. Save the exported CSV as `machine_learning/data/current_barangay_features.csv`.
3. Open Command Prompt inside `machine_learning`.
4. Execute:

```bat
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python generate_sample_training_data.py
python train_model.py
python predict_priority.py
```

5. Refresh the website Risk Analytics page. The generated output is saved to:

`public/data/ml_predictions.json`

## Near-Real-Time Hazard Signal Detection

This add-on reads current observation data and generates dashboard alerts at:

`public/data/realtime_disaster_alerts.json`

It uses these current-reading fields:

| Field | Meaning |
|---|---|
| `rainfall_mm_1h` | Rainfall observed in the last hour |
| `rainfall_mm_24h` | Rainfall observed in the last 24 hours |
| `water_level_m` | Water level from a river, creek, or flood gauge |
| `wind_speed_kph` | Current wind speed |
| `temperature_c` | Current temperature |
| `heat_index_c` | Heat index |
| `smoke_index` | Smoke/fire sensor or encoded smoke indicator |
| `ground_shaking_intensity` | Shaking intensity reading or report |
| `incident_reports` | Count of recent validated field reports |

Run once:

```bat
run_realtime_detector.bat
```

Run continuously at a low polling rate:

```bat
run_realtime_monitor_loop.bat
```

The continuous loop checks the CSV about once per minute and writes updated JSON for the dashboard page **Real-Time Alerts**.

## Prototype Camera Visual Detection

The camera detector can read from a USB camera, an IP/RTSP/HTTP camera, or a test image. It writes:

`public/data/camera_disaster_alerts.json`

The realtime source ingester automatically merges this camera output into:

`public/data/realtime_disaster_alerts.json`

USB camera example:

```bat
set CAMERA_ARGS=--camera 0 --barangay "Balasing" --save-frame
run_camera_detector.bat
```

IP/RTSP camera example:

```bat
set CAMERA_ARGS=--url "rtsp://user:password@192.168.1.50/stream1" --barangay "Balasing" --save-frame
run_camera_detector.bat
```

Continuous camera monitoring:

```bat
set CAMERA_ARGS=--camera 0 --barangay "Balasing" --save-frame
run_camera_monitor_loop.bat
```

Image test without a physical camera:

```bat
python generate_camera_test_frame.py --kind fire
python detect_camera_disasters.py --image data\camera_test_frame.jpg --barangay "Balasing" --save-frame
python fetch_realtime_sources.py
python detect_realtime_disasters.py
```

The default camera detector uses lightweight visual cues for fire-colored regions, smoke/haze, and water-like coverage. If your prototype camera already has its own trained visual model, keep the same JSON output fields and replace the detector logic in `detect_camera_disasters.py`.

## Camera Livestream in Dashboard

Run the livestream server before opening the Real-Time Alerts page.

USB camera:

```bat
set STREAM_ARGS=--camera 0 --barangay "Balasing" --camera-id "prototype-camera-1"
run_camera_livestream.bat
```

IP/RTSP camera:

```bat
set STREAM_ARGS=--url "rtsp://user:password@192.168.1.50/stream1" --barangay "Balasing" --camera-id "prototype-camera-1"
run_camera_livestream.bat
```

Test stream without a camera:

```bat
run_test_livestream.bat
```

The stream server writes:

`public/data/camera_stream_status.json`

The dashboard embeds:

`http://127.0.0.1:8765/video_feed`

## Using PAGASA, PHIVOLCS, and MDRRMO Sources

For source-based updates, run:

```bat
run_live_source_detector.bat
```

For continuous source polling:

```bat
run_live_source_monitor_loop.bat
```

The source ingester is:

```bat
python fetch_realtime_sources.py
```

It creates/updates:

- `machine_learning/data/realtime_sensor_readings.csv`
- `public/data/realtime_source_status.json`
- `public/data/realtime_disaster_alerts.json`

Supported source inputs:

- PAGASA current forecast JSON through `PAGASA_TENDAY_URL`
- PAGASA official access token through `PAGASA_TOKEN`, when required by the service
- PAGASA public rainfall forecast map service through `PAGASA_RAINFALL_FORECAST_URL` as fallback when TenDay requires a token
- PHIVOLCS latest earthquake source through `PHIVOLCS_EARTHQUAKE_URL`
- MDRRMO local field report CSV at `machine_learning/data/mdrrmo_field_reports.csv`

Example PowerShell setup before running the script:

```powershell
$env:PAGASA_TOKEN="your-official-token"
$env:PAGASA_TENDAY_URL="https://tenday.pagasa.dost.gov.ph/api/v1/tenday/current"
$env:PAGASA_RAINFALL_FORECAST_URL="https://portal.georisk.gov.ph/arcgis/rest/services/PAGASA/Rainfall_Forecast/MapServer"
$env:PHIVOLCS_EARTHQUAKE_URL="https://www.phivolcs.dost.gov.ph/earthquake-information/"
```

If an official online source is unavailable or requires agency-approved access, the system logs that source as unavailable and continues with available MDRRMO field reports.

## Method and Safety Note

The included synthetic training data makes the demonstration runnable even when no historical training dataset is available. It must not be treated as an official trained disaster model. For actual study deployment, replace the sample data with validated historical assessment and incident records, document model evaluation, and have the results reviewed by qualified disaster management personnel.

The near-real-time detector is also a decision-support tool only. It can flag hazardous signals from current readings, but it cannot guarantee advance disaster prediction. Earthquakes, for example, can only be detected after shaking is measured; they are not predicted by this module. Public warnings and evacuation instructions must still come from authorized agencies and validated field reports.
