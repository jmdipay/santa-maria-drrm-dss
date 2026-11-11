@echo off
REM Start camera livestream server for the dashboard. Close this window to stop.
cd /d "%~dp0"
IF NOT EXIST venv (py -m venv venv)
call venv\Scripts\activate.bat
python -m pip install -r requirements.txt

REM Examples:
REM set STREAM_ARGS=--camera 0 --barangay "Balasing" --camera-id "prototype-camera-1"
REM set STREAM_ARGS=--url "rtsp://user:pass@192.168.1.50/stream1" --barangay "Balasing" --camera-id "prototype-camera-1"
REM set STREAM_ARGS=--image "data\camera_test_frame.jpg" --barangay "Balasing" --camera-id "test-stream"

IF "%STREAM_ARGS%"=="" set STREAM_ARGS=--camera 0 --barangay "Camera Prototype Area" --camera-id "prototype-camera-1"
python stream_camera.py %STREAM_ARGS%
