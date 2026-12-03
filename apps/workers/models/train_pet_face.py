"""Train the pet-face model for Low Poly Pets and export it to ONNX.

Finds a dog or cat face and its left eye, right eye and nose. See README.md for the dataset,
the licences and the results. Run with uv so nothing is installed globally:

    uv run --with ultralytics python apps/workers/models/train_pet_face.py \
        --data <unzipped>/PetFaceDetection --epochs 10 --out <scratch>/run
"""

import argparse
import random
import shutil
from pathlib import Path

from ultralytics import YOLO

YAML = """path: {path}
train: {train}
val: valid/images
kpt_shape: [3, 2]
flip_idx: [1, 0, 2]
names:
  0: dog
  1: cat
"""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, help="folder holding train/ and valid/")
    ap.add_argument("--epochs", type=int, default=10)
    ap.add_argument("--imgsz", type=int, default=416)
    ap.add_argument("--out", required=True, help="folder for the run and the exported model")
    ap.add_argument("--workers", type=int, default=8)
    # on a CPU a full pass over all 21k photos takes hours: train on a share of them and keep
    # the first layers of the starting model as they are
    ap.add_argument("--share", type=float, default=0.2)
    ap.add_argument("--freeze", type=int, default=10)
    a = ap.parse_args()

    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    data_yaml = out / "pet-face.yaml"
    data = Path(a.data).resolve()
    # a random share of the training photos (Ultralytics' own "fraction" takes the first ones,
    # and the photos without pets sort first)
    images = sorted((data / "train" / "images").iterdir())
    random.Random(42).shuffle(images)
    picked = images[: round(len(images) * a.share)]
    subset = out / "train-subset.txt"
    subset.write_text("".join(f"{p.as_posix()}\n" for p in picked))
    data_yaml.write_text(YAML.format(path=data.as_posix(), train=subset.as_posix()))

    model = YOLO("yolo11n-pose.pt")
    model.train(
        data=str(data_yaml),
        epochs=a.epochs,
        imgsz=a.imgsz,
        device="cpu",
        workers=a.workers,
        patience=8,
        freeze=a.freeze,
        project=str(out),
        name="train",
        exist_ok=True,
    )

    best = out / "train" / "weights" / "best.pt"
    onnx = YOLO(str(best)).export(
        format="onnx", opset=17, imgsz=a.imgsz, dynamic=False, simplify=True
    )
    shutil.copy(onnx, out / "pet-face.onnx")
    print(f"exported {out / 'pet-face.onnx'}")


if __name__ == "__main__":
    main()
