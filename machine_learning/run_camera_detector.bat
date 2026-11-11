@echo off
REM One-shot camera visual detection. Change CAMERA_ARGS for your prototype camera.
cd /d "%~dp0"
IF NOT EXIST venv (py -m venv venv)
call venv\Scripts\activate.bat
python -m pip install -r requirements.txt

REM Examples:
REM set CAMERA_ARGS=--camera 0 --barangay "Balasing" --save-frame
REM set CAMERA_ARGS=--url "rtsp://user:pass@192.168.1.50/stream1" --barangay "Balasing" --save-frame
REM set CAMERA_ARGS=--image "data\camera_test_frame.jpg" --barangay "Balasing" --save-frame

IF "%CAMERA_ARGS%"=="" set CAMERA_ARGS=--camera 0 --barangay "Camera Prototype Area" --save-frame
python detect_camera_disasters.py %CAMERA_ARGS%
python fetch_realtime_sources.py
python detect_realtime_disasters.py
pause
