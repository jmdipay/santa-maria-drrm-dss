@echo off
REM One-shot near-real-time hazard detection update for Windows/XAMPP demo.
cd /d "%~dp0"
IF NOT EXIST venv (py -m venv venv)
call venv\Scripts\activate.bat
python -m pip install -r requirements.txt
python generate_realtime_training_data.py
python train_realtime_detector.py
python detect_realtime_disasters.py
pause
