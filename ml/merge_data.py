"""Merge the HF classification data with the Roboflow dataset (ml/data2) into ml/data/combined.

Roboflow labels are per box, so images are used whole (no cropping):
  - one box, or several boxes of the same class -> that class
  - several boxes of different classes          -> dropped (no single label fits)
  - no boxes                                    -> no_bin
  - overflowing                                 -> full

Test sets are copied first, so no image can end up in training if it is also
in a test set. Duplicate images (identical file contents) are kept once.

Output: ml/data/combined/{train,val,test_real,test_roboflow}/{empty,halffull,full,no_bin}
Re-running overwrites files with the same names; delete the folder first for a clean rebuild.

Usage (from the project root):
  python ml/merge_data.py
"""

import hashlib
import shutil
from collections import Counter
from pathlib import Path

ML_DIR = Path(__file__).resolve().parent
HF_DIR = ML_DIR / "data" / "cls"
RF_DIR = ML_DIR / "data2"
OUT_DIR = ML_DIR / "data" / "combined"

CLASSES = ["empty", "halffull", "full", "no_bin"]
RF_NAMES = {0: "empty", 1: "full", 2: "halffull", 3: "full"}  # Roboflow ids; overflowing -> full
IMG_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}

seen_hashes = set()
stats = Counter()


def file_hash(path):
    return hashlib.md5(path.read_bytes()).hexdigest()


def add(src, split, label, tag):
    digest = file_hash(src)
    if digest in seen_hashes:
        stats["duplicate skipped"] += 1
        return
    seen_hashes.add(digest)
    dest_dir = OUT_DIR / split / label
    dest_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest_dir / f"{tag}_{src.name}")
    stats[f"{split}/{label}"] += 1


def roboflow_label(label_path):
    """Whole-image label from the YOLO box file, or None if the boxes disagree."""
    if not label_path.exists():
        return "no_bin"
    rows = [line.split() for line in label_path.read_text().splitlines() if line.strip()]
    if not rows:
        return "no_bin"
    class_ids = {int(row[0]) for row in rows}
    if len(class_ids) > 1:
        return None
    return RF_NAMES[class_ids.pop()]


def add_roboflow(split_in, split_out):
    img_dir = RF_DIR / split_in / "images"
    label_dir = RF_DIR / split_in / "labels"
    for img in sorted(p for p in img_dir.iterdir() if p.suffix.lower() in IMG_EXTS):
        label = roboflow_label(label_dir / (img.stem + ".txt"))
        if label is None:
            stats["roboflow mixed-class dropped"] += 1
            continue
        add(img, split_out, label, "rf")


def add_hf(split):
    for cls in CLASSES[:3]:
        for img in sorted((HF_DIR / split / cls).glob("*")):
            if img.suffix.lower() in IMG_EXTS:
                add(img, split, cls, "hf")


def add_hf_test_real():
    for cls in CLASSES[:3]:
        for img in sorted((HF_DIR / "test_real" / cls).glob("*")):
            if img.suffix.lower() in IMG_EXTS:
                add(img, "test_real", cls, "hf")


def main():
    # Test sets first, so duplicates are removed from training, not from the tests
    add_hf_test_real()
    add_roboflow("test", "test_roboflow")
    add_hf("val")
    add_roboflow("valid", "val")
    add_hf("train")
    add_roboflow("train", "train")

    print(f"Output: {OUT_DIR}")
    for key, count in sorted(stats.items()):
        print(f"  {key:<30} {count}")


if __name__ == "__main__":
    main()
