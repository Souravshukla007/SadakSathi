"""Road video scans run the model on every Nth frame only (skipped frames are just grabbed)."""

from types import SimpleNamespace

import numpy as np
import pytest

pytest.importorskip("torch")
cv2 = pytest.importorskip("cv2")


def test_only_every_nth_frame_reaches_the_model(tmp_path):
    from ml.detection import assess_road_video

    path = str(tmp_path / "clip.avi")
    writer = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"MJPG"), 10, (64, 48))
    for i in range(12):
        writer.write(np.full((48, 64, 3), i * 20, np.uint8))
    writer.release()

    calls = []

    def fake_model(image, **_):
        calls.append(int(image[0, 0, 0]))  # pixel value tells which frame this was
        return [SimpleNamespace(boxes=None, masks=None)]

    result = assess_road_video(path, model=fake_model, sample_rate=5)

    assert result["success"], result
    assert result["total_frames_analyzed"] == 3  # frames 0, 5, 10 of 12
    assert len(calls) == 3
    assert [round(v / 20) for v in calls] == [0, 5, 10]
