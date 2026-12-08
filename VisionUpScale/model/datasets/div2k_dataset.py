"""
VisionUpscale - DIV2K & Benchmark Dataset Loaders
==================================================
PyTorch Dataset and DataLoader builders for ESRGAN 4x super-resolution training,
validation, and inference.
"""

from pathlib import Path
from typing import Dict, List, Optional, Tuple
import random

import numpy as np
from PIL import Image
import torch
from torch.utils.data import Dataset, DataLoader


IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".bmp", ".webp")


def _list_images(directory: Path) -> List[Path]:
    """Return sorted image file paths inside directory."""
    if not directory.exists():
        return []
    files = [
        p for p in directory.iterdir()
        if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
    ]
    return sorted(files)


def _pil_to_tensor(img: Image.Image) -> torch.Tensor:
    """Convert RGB PIL Image to float32 tensor in [0, 1] with shape (3, H, W)."""
    arr = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
    return torch.from_numpy(np.ascontiguousarray(arr.transpose(2, 0, 1)))


class DIV2KDataset(Dataset):
    """
    Paired High-Resolution / Low-Resolution image dataset for super-resolution.

    If `lr_dir` is omitted or missing a corresponding file, LR images are generated
    on-the-fly from HR images using bicubic downsampling (matching standard SR
    degradation protocol).
    """

    def __init__(
        self,
        hr_dir: Optional[str] = None,
        lr_dir: Optional[str] = None,
        root_dir: Optional[str] = None,
        patch_size: int = 128,
        scale_factor: int = 4,
        split: str = "train",
        augmentation: Optional[Dict] = None,
        full_image: bool = False,
    ) -> None:
        super().__init__()
        self.scale_factor = scale_factor
        self.patch_size = patch_size - (patch_size % scale_factor)
        self.split = split
        self.full_image = full_image

        if hr_dir is None and root_dir is not None:
            root = Path(root_dir)
            candidate = (
                root / "DIV2K_train_HR"
                if split == "train"
                else root / "DIV2K_valid_HR"
            )
            hr_dir = str(candidate if candidate.exists() else root)

        if hr_dir is None:
            raise ValueError("Either hr_dir or root_dir must be provided")

        self.hr_dir = Path(hr_dir)
        self.lr_dir = Path(lr_dir) if lr_dir else None

        self.hr_files = _list_images(self.hr_dir)
        if not self.hr_files:
            raise FileNotFoundError(f"No images found in HR directory: {self.hr_dir}")

        if isinstance(augmentation, bool):
            self.aug = {
                "random_crop": augmentation,
                "random_horizontal_flip": augmentation,
                "random_vertical_flip": augmentation,
                "random_rotation": augmentation,
            }
        elif isinstance(augmentation, dict):
            self.aug = augmentation
        else:
            self.aug = {
                "random_crop": split == "train",
                "random_horizontal_flip": split == "train",
                "random_vertical_flip": False,
                "random_rotation": split == "train",
            }

    def __len__(self) -> int:
        return len(self.hr_files)

    def get_image_name(self, idx: int) -> str:
        return self.hr_files[idx].name

    def _find_lr_path(self, hr_path: Path) -> Optional[Path]:
        if self.lr_dir is None or not self.lr_dir.exists():
            return None
        direct = self.lr_dir / hr_path.name
        if direct.exists():
            return direct
        x4_name = self.lr_dir / f"{hr_path.stem}x{self.scale_factor}{hr_path.suffix}"
        if x4_name.exists():
            return x4_name
        return None

    def _ensure_min_size(self, img: Image.Image, min_w: int, min_h: int) -> Image.Image:
        w, h = img.size
        if w >= min_w and h >= min_h:
            return img
        scale = max(min_w / w, min_h / h)
        new_w = max(min_w, int(round(w * scale)))
        new_h = max(min_h, int(round(h * scale)))
        return img.resize((new_w, new_h), Image.Resampling.BICUBIC)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, torch.Tensor]:
        hr_path = self.hr_files[idx]
        hr_img = Image.open(hr_path).convert("RGB")
        lr_path = self._find_lr_path(hr_path)

        if self.full_image:
            # Make HR divisible by scale_factor for exact alignment
            w, h = hr_img.size
            w_crop = w - (w % self.scale_factor)
            h_crop = h - (h % self.scale_factor)
            hr_img = hr_img.crop((0, 0, w_crop, h_crop))
            if lr_path is not None:
                lr_img = Image.open(lr_path).convert("RGB")
                lr_img = lr_img.crop((0, 0, w_crop // self.scale_factor, h_crop // self.scale_factor))
            else:
                lr_img = hr_img.resize(
                    (w_crop // self.scale_factor, h_crop // self.scale_factor),
                    Image.Resampling.BICUBIC,
                )
            return _pil_to_tensor(lr_img), _pil_to_tensor(hr_img)

        hr_img = self._ensure_min_size(hr_img, self.patch_size, self.patch_size)
        w, h = hr_img.size

        if self.split == "train" and self.aug.get("random_crop", True):
            max_x = w - self.patch_size
            max_y = h - self.patch_size
            # Align crop origin to scale_factor so paired LR coordinates stay exact
            left = (random.randint(0, max_x) // self.scale_factor) * self.scale_factor
            top = (random.randint(0, max_y) // self.scale_factor) * self.scale_factor
        else:
            left = ((w - self.patch_size) // 2 // self.scale_factor) * self.scale_factor
            top = ((h - self.patch_size) // 2 // self.scale_factor) * self.scale_factor

        hr_patch = hr_img.crop((left, top, left + self.patch_size, top + self.patch_size))

        if lr_path is not None:
            lr_full = Image.open(lr_path).convert("RGB")
            lr_left = left // self.scale_factor
            lr_top = top // self.scale_factor
            lr_size = self.patch_size // self.scale_factor
            if (
                lr_left + lr_size <= lr_full.width
                and lr_top + lr_size <= lr_full.height
            ):
                lr_patch = lr_full.crop((lr_left, lr_top, lr_left + lr_size, lr_top + lr_size))
            else:
                lr_patch = hr_patch.resize((lr_size, lr_size), Image.Resampling.BICUBIC)
        else:
            lr_size = self.patch_size // self.scale_factor
            lr_patch = hr_patch.resize((lr_size, lr_size), Image.Resampling.BICUBIC)

        if self.split == "train":
            if self.aug.get("random_horizontal_flip", True) and random.random() < 0.5:
                hr_patch = hr_patch.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
                lr_patch = lr_patch.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            if self.aug.get("random_vertical_flip", False) and random.random() < 0.5:
                hr_patch = hr_patch.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
                lr_patch = lr_patch.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            if self.aug.get("random_rotation", True):
                k = random.randint(0, 3)
                if k:
                    angle = k * 90
                    hr_patch = hr_patch.rotate(angle)
                    lr_patch = lr_patch.rotate(angle)

        return _pil_to_tensor(lr_patch), _pil_to_tensor(hr_patch)


class InferenceDataset(Dataset):
    """Dataset of standalone LR images for super-resolution inference."""

    def __init__(self, image_dir: str) -> None:
        super().__init__()
        self.image_dir = Path(image_dir)
        self.files = _list_images(self.image_dir)
        if not self.files:
            raise FileNotFoundError(f"No images found in directory: {self.image_dir}")

    def __len__(self) -> int:
        return len(self.files)

    def get_image_name(self, idx: int) -> str:
        return self.files[idx].name

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, str]:
        path = self.files[idx]
        img = Image.open(path).convert("RGB")
        return _pil_to_tensor(img), path.name


def build_dataloaders(config: Dict) -> Tuple[DataLoader, DataLoader]:
    """Build training and validation DataLoaders from configuration."""
    ds_cfg = config["dataset"]
    scale = ds_cfg["scale_factor"]
    patch_size = ds_cfg["patch_size"]

    train_hr = Path(ds_cfg["train_hr_dir"])
    val_hr = Path(ds_cfg["val_hr_dir"])

    if not train_hr.exists():
        raise FileNotFoundError(
            f"Training HR directory not found at '{train_hr}'. "
            "Run `python scripts/download_div2k.py` or set dataset paths in model/config.yaml."
        )

    train_dataset = DIV2KDataset(
        hr_dir=str(train_hr),
        lr_dir=ds_cfg.get("train_lr_dir"),
        patch_size=patch_size,
        scale_factor=scale,
        split="train",
        augmentation=ds_cfg.get("augmentation"),
    )

    if val_hr.exists():
        val_dataset = DIV2KDataset(
            hr_dir=str(val_hr),
            lr_dir=ds_cfg.get("val_lr_dir"),
            patch_size=patch_size,
            scale_factor=scale,
            split="val",
            augmentation=False,
        )
    else:
        val_dataset = DIV2KDataset(
            hr_dir=str(train_hr),
            lr_dir=ds_cfg.get("train_lr_dir"),
            patch_size=patch_size,
            scale_factor=scale,
            split="val",
            augmentation=False,
        )

    num_workers = ds_cfg.get("num_workers", 0)
    pin_memory = ds_cfg.get("pin_memory", False) and torch.cuda.is_available()

    train_loader = DataLoader(
        train_dataset,
        batch_size=ds_cfg["batch_size"]["train"],
        shuffle=True,
        num_workers=num_workers,
        pin_memory=pin_memory,
        drop_last=True,
    )

    val_loader = DataLoader(
        val_dataset,
        batch_size=ds_cfg["batch_size"]["val"],
        shuffle=False,
        num_workers=num_workers,
        pin_memory=pin_memory,
    )

    return train_loader, val_loader
