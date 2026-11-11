"""Create simple synthetic camera frames for testing visual detection."""
from __future__ import annotations

import argparse
from pathlib import Path

import cv2
import numpy as np

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / "data" / "camera_test_frame.jpg"


def make_frame(kind: str) -> np.ndarray:
    frame = np.full((360, 640, 3), (85, 95, 95), dtype=np.uint8)
    cv2.rectangle(frame, (0, 230), (640, 360), (70, 80, 85), -1)

    if kind == "fire":
        cv2.rectangle(frame, (250, 145), (390, 330), (35, 90, 230), -1)
        cv2.circle(frame, (310, 210), 60, (0, 150, 255), -1)
        cv2.circle(frame, (330, 185), 38, (0, 220, 255), -1)
        cv2.rectangle(frame, (210, 75), (440, 160), (145, 145, 145), -1)
    elif kind == "flood":
        cv2.rectangle(frame, (0, 170), (640, 360), (145, 115, 80), -1)
        cv2.line(frame, (0, 210), (640, 205), (190, 165, 125), 7)
    elif kind == "smoke":
        frame[:] = (155, 155, 155)
        cv2.GaussianBlur(frame, (41, 41), 0, frame)
        cv2.rectangle(frame, (220, 240), (420, 360), (55, 55, 55), -1)
    else:
        cv2.rectangle(frame, (60, 130), (580, 250), (80, 130, 80), -1)
        cv2.rectangle(frame, (0, 255), (640, 360), (80, 80, 80), -1)

    return frame


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--kind", choices=["normal", "fire", "flood", "smoke"], default="fire")
    parser.add_argument("--output", default=str(OUTPUT))
    args = parser.parse_args()

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(output), make_frame(args.kind))
    print(f"Camera test frame created: {output}")


if __name__ == "__main__":
    main()
