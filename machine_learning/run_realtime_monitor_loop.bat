@echo off
REM Continuous near-real-time hazard detection loop. Close this window to stop.
cd /d "%~dp0"
IF NOT EXIST venv (py -m venv venv)
call venv\Scripts\activate.bat
python -m pip install -r requirements.txt
python generate_realtime_training_data.py
python train_realtime_detector.py
python detect_realtime_disasters.py --watch --interval 60
