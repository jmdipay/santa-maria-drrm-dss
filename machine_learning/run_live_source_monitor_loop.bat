@echo off
REM Poll PAGASA/PHIVOLCS/MDRRMO sources every 60 seconds. Close this window to stop.
cd /d "%~dp0"
IF NOT EXIST venv (py -m venv venv)
call venv\Scripts\activate.bat
python -m pip install -r requirements.txt
IF NOT EXIST models\realtime_disaster_detector.joblib (
  python generate_realtime_training_data.py
  python train_realtime_detector.py
)
:loop
python fetch_realtime_sources.py
python detect_realtime_disasters.py
timeout /t 60 /nobreak
goto loop
