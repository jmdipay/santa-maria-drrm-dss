@echo off
REM Pull PAGASA/PHIVOLCS/MDRRMO sources once, then update realtime alerts.
cd /d "%~dp0"
IF NOT EXIST venv (py -m venv venv)
call venv\Scripts\activate.bat
python -m pip install -r requirements.txt
IF NOT EXIST models\realtime_disaster_detector.joblib (
  python generate_realtime_training_data.py
  python train_realtime_detector.py
)
python fetch_realtime_sources.py
python detect_realtime_disasters.py
pause
