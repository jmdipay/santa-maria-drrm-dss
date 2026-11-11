@echo off
REM Optional ML demonstration pipeline for Windows.
cd /d "%~dp0"
IF NOT EXIST venv (py -m venv venv)
call venv\Scripts\activate.bat
python -m pip install -r requirements.txt
python generate_sample_training_data.py
python train_model.py
python predict_priority.py
pause
