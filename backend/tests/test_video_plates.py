"""Video scans read each tracked plate once, from its largest sighting (not the first, tiny one)."""

from types import SimpleNamespace

import numpy as np
import pytest

torch = pytest.importorskip("torch")
pytest.importorskip("cv2")


class Boxes(SimpleNamespace):
    def __len__(self):
        return len(self.xyxy)


def _frame(x2: int):
    """One tracked result: plate track 7 with its box ending at x2 (so its width grows or shrinks)."""
    boxes = Boxes(xyxy=torch.tensor([[10.0, 10.0, float(x2), 30.0]]), conf=torch.tensor([0.9]), cls=torch.tensor([0]), id=torch.tensor([7]))
    return SimpleNamespace(boxes=boxes, orig_img=np.zeros((100, 200, 3), np.uint8))


def test_plate_is_read_once_from_its_biggest_crop(tmp_path, monkeypatch):
    import ml.traffic as traffic

    reads = []
    monkeypatch.setattr(traffic, "_florence_ocr_loaded", True)
    monkeypatch.setattr(traffic, "read_plate_text", lambda img, bbox: reads.append(img.shape[:2]) or "MH12AB1234")

    model = SimpleNamespace(names={0: "Plate"}, track=lambda **_: iter([_frame(20), _frame(50), _frame(30)]))
    video = tmp_path / "clip.mp4"
    video.write_bytes(b"")

    result = traffic.assess_traffic_video(str(video), model=model, frame_stride=1)

    assert result["success"], result
    assert reads == [(32, 52)]  # one call, on the 40 px wide box plus the 6 px margin each side
    assert result["violations"][0]["plate_text"] == "MH12AB1234"
