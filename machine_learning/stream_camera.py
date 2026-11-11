"""Serve a prototype camera as an MJPEG livestream for the dashboard.

Examples:
- USB webcam: python stream_camera.py --camera 0 --barangay "Balasing"
- RTSP/IP cam: python stream_camera.py --url "rtsp://user:pass@192.168.1.50/stream1"
- Test image:  python stream_camera.py --image data/camera_test_frame.jpg
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import cv2

BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
STATUS_FILE = ROOT / "public" / "data" / "camera_stream_status.json"
DEFAULT_IMAGE = BASE / "data" / "camera_test_frame.jpg"


class StreamState:
    def __init__(self, args: argparse.Namespace) -> None:
        self.args = args
        self.bound_url = f"http://{args.host}:{args.port}"
        self.stream_url = f"{self.bound_url}/video_feed"
        self.snapshot_url = f"{self.bound_url}/snapshot.jpg"

    @property
    def source(self) -> int | str:
        if self.args.image:
            return str(Path(self.args.image))
        if self.args.url:
            return self.args.url
        return int(self.args.camera)


def write_status(state: StreamState, status: str, detail: str = "") -> None:
    STATUS_FILE.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "camera_id": state.args.camera_id,
        "barangay": state.args.barangay,
        "status": status,
        "detail": detail,
        "source": str(state.source),
        "stream_url": state.stream_url,
        "snapshot_url": state.snapshot_url,
        "disclaimer": "Camera livestream is for monitoring support only. Verify hazards before public action.",
    }
    temp_output = STATUS_FILE.with_suffix(".json.tmp")
    temp_output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    temp_output.replace(STATUS_FILE)


def open_capture(state: StreamState) -> cv2.VideoCapture | None:
    if state.args.image:
        return None
    capture = cv2.VideoCapture(state.source)
    if not capture.isOpened():
        capture.release()
        return None
    return capture


def read_image_frame(path: str) -> Any:
    image_path = Path(path)
    if not image_path.exists() and DEFAULT_IMAGE.exists():
        image_path = DEFAULT_IMAGE
    frame = cv2.imread(str(image_path))
    if frame is None:
        raise FileNotFoundError(f"Unable to read stream image: {image_path}")
    return frame


def encode_frame(frame: Any, width: int, quality: int) -> bytes:
    if width > 0:
        height = int(frame.shape[0] * (width / frame.shape[1]))
        frame = cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA)
    ok, encoded = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        raise RuntimeError("Unable to encode camera frame.")
    return encoded.tobytes()


def make_handler(state: StreamState) -> type[BaseHTTPRequestHandler]:
    class CameraStreamHandler(BaseHTTPRequestHandler):
        server_version = "SMDRRMCameraStream/1.0"

        def log_message(self, format: str, *args: Any) -> None:
            if state.args.verbose:
                super().log_message(format, *args)

        def send_common_headers(self, content_type: str) -> None:
            self.send_response(200)
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Type", content_type)
            self.end_headers()

        def do_GET(self) -> None:
            if self.path.startswith("/status.json"):
                self.send_common_headers("application/json")
                payload = {
                    "camera_id": state.args.camera_id,
                    "barangay": state.args.barangay,
                    "status": "running",
                    "stream_url": state.stream_url,
                    "snapshot_url": state.snapshot_url,
                    "generated_at": datetime.now().isoformat(timespec="seconds"),
                }
                self.wfile.write(json.dumps(payload).encode("utf-8"))
                return

            if self.path.startswith("/snapshot.jpg"):
                self.serve_snapshot()
                return

            if self.path in {"/", "/video_feed"} or self.path.startswith("/video_feed?"):
                self.serve_mjpeg()
                return

            self.send_error(404, "Not found")

        def get_frame(self, capture: cv2.VideoCapture | None = None) -> Any:
            if state.args.image:
                return read_image_frame(state.args.image)
            if capture is None:
                capture = open_capture(state)
                if capture is None:
                    raise RuntimeError(f"Unable to open camera source: {state.source}")
                try:
                    ok, frame = capture.read()
                finally:
                    capture.release()
            else:
                ok, frame = capture.read()
            if not ok or frame is None:
                raise RuntimeError("Camera source did not return a frame.")
            return frame

        def serve_snapshot(self) -> None:
            try:
                jpeg = encode_frame(self.get_frame(), state.args.width, state.args.jpeg_quality)
            except Exception as exc:
                self.send_error(503, str(exc))
                return
            self.send_common_headers("image/jpeg")
            self.wfile.write(jpeg)

        def serve_mjpeg(self) -> None:
            self.send_response(200)
            self.send_header("Age", "0")
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
            self.end_headers()

            capture = open_capture(state)
            delay = 1.0 / max(1, state.args.fps)
            try:
                while True:
                    frame = self.get_frame(capture)
                    jpeg = encode_frame(frame, state.args.width, state.args.jpeg_quality)
                    self.wfile.write(b"--frame\r\n")
                    self.wfile.write(b"Content-Type: image/jpeg\r\n")
                    self.wfile.write(f"Content-Length: {len(jpeg)}\r\n\r\n".encode("ascii"))
                    self.wfile.write(jpeg)
                    self.wfile.write(b"\r\n")
                    time.sleep(delay)
            except (BrokenPipeError, ConnectionResetError):
                return
            except Exception as exc:
                write_status(state, "error", str(exc))
                return
            finally:
                if capture is not None:
                    capture.release()

    return CameraStreamHandler


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Serve camera livestream for the dashboard.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--camera", default="0", help="USB camera index.")
    parser.add_argument("--url", default="", help="RTSP/HTTP camera stream URL.")
    parser.add_argument("--image", default="", help="Image path to loop as a test stream.")
    parser.add_argument("--barangay", default="Camera Prototype Area")
    parser.add_argument("--camera-id", default="prototype-camera-1")
    parser.add_argument("--fps", type=int, default=8)
    parser.add_argument("--width", type=int, default=720)
    parser.add_argument("--jpeg-quality", type=int, default=82)
    parser.add_argument("--verbose", action="store_true")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    state = StreamState(args)
    write_status(state, "running", "Camera livestream server started.")
    server = ThreadingHTTPServer((args.host, args.port), make_handler(state))
    print(f"Camera stream running: {state.stream_url}")
    print(f"Snapshot endpoint: {state.snapshot_url}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        write_status(state, "stopped", "Camera livestream server stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
