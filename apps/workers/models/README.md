# Pet face model (Low Poly Pets)

`pet-face.onnx` finds a dog's or cat's face in a photo, plus its left eye, right eye and nose.
Low Poly Pets uses these points to paint one of @jeanxcrj's sample faces onto a new pet. The
worker runs it in `src/workers/lowpoly-face-child.ts`, using `src/workers/pet-face.ts`.

## Where it comes from

- **Dataset:** "Dog and Cat Face Detection" by Vlad Smirnov, version 1,
  https://www.kaggle.com/datasets/vladsmirno/petfacedetection. Licence: Apache 2.0.
  - About 25,000 photos (from Petfinder and similar sites), each pet face marked with a box,
    left eye, right eye and nose.
  - It also includes COCO photos without animals as examples of "no pet".
  - The marks were placed by GroundingDINO (another AI model) and then checked by hand, so a
    few are slightly off.
- **Model:** Ultralytics `yolo11n-pose` (licence AGPL-3.0), fine-tuned on that dataset.

## Rebuilding it

Unzip the dataset, then from the repo root:

```bash
uv run --with ultralytics python apps/workers/models/train_pet_face.py \
    --data <unzipped>/PetFaceDetection --out <scratch>/run
cp <scratch>/run/pet-face.onnx apps/workers/models/pet-face.onnx
```

The defaults are set for a CPU:

| Setting | Value | Why |
|---|---|---|
| Photos used | a random 20% of the training photos | a full pass on all of them takes hours |
| Passes over the photos | 10 | |
| Image size | 416 px | keeps small faces findable |
| Frozen layers | the first 10, as they come from the starting model | makes each step about 10× faster |

## Measuring it

```bash
bun apps/workers/models/eval-pet-face.ts <unzipped>/PetFaceDetection
```

The script scores the 5,694 held-out photos and 500 photos without pets. Errors are measured in
eye gaps (the distance between the two eyes), so big and small faces are judged the same way.

Bar for shipping:
- median error under 0.15 eye gaps
- at most 3% of found faces with a point more than half an eye gap off
- a face found in at least 85% of photos

`MIN_SCORE` in `src/workers/pet-face.ts` is the cut-off chosen from that table.

## Results

Trained 2026-12-03: 10 passes on a CPU, 1.25 hours. Pose mAP50 on the held-out photos: 0.989.

| Cut-off | Faces found | Median error | Points > 0.5 gap off | False hits (no pet) |
|---|---|---|---|---|
| 0.50 | 98.5% | 0.100 | 3.5% | 1.0% |
| 0.65 | 97.5% | 0.099 | 3.0% | 1.0% |
| 0.70 | 96.8% | 0.099 | 2.8% | 0.8% |
| **0.75** | **96.2%** | **0.098** | **2.6%** | **0.4%** |
| 0.80 | 95.0% | 0.098 | 2.2% | 0.4% |
| 0.90 | 80.8% | 0.093 | 0.7% | 0.0% |

`MIN_SCORE` is 0.75. 0.65 is the lowest cut-off that meets the bar, but 0.75 gives up only
1.3% of faces and has fewer false hits, which matters more here: a face painted in the wrong
place is worse than no face.

Black dogs should get a face as reliably as white ones. Split by how bright the fur is inside
the face box (0 is black, 255 is white), at the 0.75 cut-off:

| Fur | Photos | Faces found | Median error | Points > 0.5 gap off |
|---|---|---|---|---|
| Dark (under 80) | 279 | 93.5% | 0.106 | 2.7% |
| Middle (80 to 160) | 5,048 | 96.3% | 0.098 | 2.6% |
| Light (over 160) | 367 | 96.2% | 0.093 | 1.7% |

Dark fur is found a little less often, but the points are just as accurate, and every group
meets the bar.

The app also turns a face away when the eyes are closer together than a fifth of the face's
width. Front-on, they're about a third of it apart (the median in the labels is 0.345), and
only 0.28% of labelled faces fall under a fifth. Under that, the pet is usually side-on, and
the model has guessed where the hidden eye is.
