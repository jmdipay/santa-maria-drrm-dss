@echo off
REM Start a test livestream from a synthetic frame.
cd /d "%~dp0"
IF NOT EXIST venv (py -m venv venv)
call venv\Scripts\activate.bat
python -m pip install -r requirements.txt
python generate_camera_test_frame.py --kind fire
python stream_camera.py --image "data\camera_test_frame.jpg" --barangay "Balasing" --camera-id "test-camera-stream"
