#!/usr/bin/env python3
"""
VisionUpscale ESRGAN Evaluation Script
======================================
Evaluate trained ESRGAN model (PyTorch checkpoint or ONNX model) on test datasets.

Computes:
- PSNR (Peak Signal-to-Noise Ratio, Y-channel)
- SSIM (Structural Similarity Index, Y-channel)
- Bicubic baseline PSNR/SSIM comparison on the same images
- Processing time and throughput
- Saves visual comparison strips and YAML/JSON reports
"""

import argparse
from collections import OrderedDict
import json
import time
from pathlib import Path
from typing import Dict, Optional

import yaml
import torch
import torch.nn as nn
import torch.nn.functional as F
import cv2
import numpy as np
from tqdm import tqdm
from PIL import Image

from models.generator import build_generator
from datasets.div2k_dataset import DIV2KDataset
from utils.metrics import compute_psnr, compute_ssim, MetricTracker
from utils.helpers import setup_logger, get_device


def map_realesrgan_state_dict(state_dict: Dict[str, torch.Tensor]) -> OrderedDict:
    """Map Real-ESRGAN / BasicSR RRDBNet keys to ESRGANGenerator keys when needed."""
    if any(k.startswith("upsample_blocks.") for k in state_dict):
        return OrderedDict(
            (k[7:] if k.startswith("module.") else k, v)
            for k, v in state_dict.items()
        )

    mapped = OrderedDict()
    for raw_k, v in state_dict.items():
        k = raw_k[7:] if raw_k.startswith("module.") else raw_k
        if k.startswith("body.") and ".conv" in k:
            # body.{i}.rdb{j}.conv{1..5}.{weight,bias} -> body.{i}.rdb{j}.layers.{0..4}.conv.{weight,bias}
            parts = k.split(".")
            if len(parts) == 5 and parts[3].startswith("conv"):
                conv_idx = int(parts[3].replace("conv", "")) - 1
                k = f"{parts[0]}.{parts[1]}.{parts[2]}.layers.{conv_idx}.conv.{parts[4]}"
        elif k.startswith("conv_up1."):
            k = k.replace("conv_up1.", "upsample_blocks.0.conv.")
        elif k.startswith("conv_up2."):
            k = k.replace("conv_up2.", "upsample_blocks.1.conv.")
        mapped[k] = v
    return mapped


def load_checkpoint_into_generator(model: nn.Module, checkpoint_path: str, device: torch.device) -> nn.Module:
    """Load PyTorch checkpoint (training checkpoint or official ESRGAN/RealESRGAN weights)."""
    checkpoint = torch.load(checkpoint_path, map_location=device, weights_only=False)
    if isinstance(checkpoint, dict):
        if "params_ema" in checkpoint:
            state_dict = checkpoint["params_ema"]
        elif "params" in checkpoint:
            state_dict = checkpoint["params"]
        elif "generator" in checkpoint:
            state_dict = checkpoint["generator"]
        elif "generator_state_dict" in checkpoint:
            state_dict = checkpoint["generator_state_dict"]
        elif "model_state_dict" in checkpoint:
            state_dict = checkpoint["model_state_dict"]
        else:
            state_dict = checkpoint
    else:
        state_dict = checkpoint

    mapped = map_realesrgan_state_dict(state_dict)
    model.load_state_dict(mapped, strict=True)
    model.eval()
    return model


def _tensor_to_uint8_rgb(tensor: torch.Tensor) -> np.ndarray:
    arr = tensor.detach().cpu().clamp(0.0, 1.0).numpy()
    if arr.ndim == 4:
        arr = arr[0]
    return (arr.transpose(1, 2, 0) * 255.0).round().astype(np.uint8)


class ESRGANEvaluator:
    """Evaluate ESRGAN model on test datasets against bicubic interpolation."""

    def __init__(self, config: Dict, args: argparse.Namespace):
        self.config = config
        self.args = args
        self.device = get_device()
        self.logger = setup_logger("visionupscale_eval")
        self.model = self._load_model()
        self.output_dir = Path(args.output)
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.logger.info("Evaluator initialized successfully")

    def _load_model(self) -> nn.Module:
        self.logger.info(f"Loading model from {self.args.checkpoint}")
        model = build_generator(self.config).to(self.device)
        return load_checkpoint_into_generator(model, self.args.checkpoint, self.device)

    def evaluate_directory(self, dataset_dir: Path, dataset_name: str) -> Dict[str, float]:
        if not dataset_dir.exists():
            self.logger.warning(f"Dataset {dataset_name} not found at {dataset_dir}")
            return {}

        hr_dir = dataset_dir / "HR" if (dataset_dir / "HR").exists() else dataset_dir
        lr_dir = dataset_dir / "LR" if (dataset_dir / "LR").exists() else None

        dataset = DIV2KDataset(
            hr_dir=str(hr_dir),
            lr_dir=str(lr_dir) if lr_dir else None,
            patch_size=self.config["dataset"]["patch_size"],
            scale_factor=self.config["scale_factor"],
            split="val",
            full_image=True,
        )
        return self._evaluate_images(dataset, dataset_name)

    def evaluate_dataset(self, dataset_name: str) -> Dict[str, float]:
        if self.args.dataset_dir:
            return self.evaluate_directory(Path(self.args.dataset_dir), dataset_name)
        dataset_path = Path(self.config["dataset"]["data_root"]) / dataset_name
        return self.evaluate_directory(dataset_path, dataset_name)

    def _evaluate_images(self, dataset: DIV2KDataset, dataset_name: str) -> Dict[str, float]:
        sr_tracker = MetricTracker()
        bicubic_tracker = MetricTracker()
        processing_times = []
        per_image = []

        output_subdir = self.output_dir / dataset_name
        if self.args.save_images:
            output_subdir.mkdir(parents=True, exist_ok=True)

        with torch.no_grad():
            for idx in tqdm(range(len(dataset)), desc=f"Evaluating {dataset_name}"):
                lr_img, hr_img = dataset[idx]
                lr_batch = lr_img.unsqueeze(0).to(self.device)
                hr_batch = hr_img.unsqueeze(0).to(self.device)

                start_time = time.perf_counter()
                sr_batch = self.model(lr_batch)
                if self.device.type == "cuda":
                    torch.cuda.synchronize()
                elapsed = time.perf_counter() - start_time
                processing_times.append(elapsed)

                bicubic_batch = F.interpolate(
                    lr_batch,
                    size=(hr_batch.shape[2], hr_batch.shape[3]),
                    mode="bicubic",
                    align_corners=False,
                ).clamp(0.0, 1.0)

                sr_tracker.update(sr_batch, hr_batch)
                bicubic_tracker.update(bicubic_batch, hr_batch)

                img_psnr = compute_psnr(sr_batch[0], hr_batch[0])
                img_ssim = compute_ssim(sr_batch[0], hr_batch[0])
                bic_psnr = compute_psnr(bicubic_batch[0], hr_batch[0])
                bic_ssim = compute_ssim(bicubic_batch[0], hr_batch[0])
                img_name = dataset.get_image_name(idx)

                per_image.append({
                    "image": img_name,
                    "lr_size": f"{lr_img.shape[2]}x{lr_img.shape[1]}",
                    "hr_size": f"{hr_img.shape[2]}x{hr_img.shape[1]}",
                    "esrgan_psnr": round(img_psnr, 4),
                    "esrgan_ssim": round(img_ssim, 4),
                    "bicubic_psnr": round(bic_psnr, 4),
                    "bicubic_ssim": round(bic_ssim, 4),
                    "time_sec": round(elapsed, 4),
                })

                if self.args.save_images:
                    self._save_comparison(
                        lr_img, sr_batch.squeeze(0), hr_img, output_subdir / img_name
                    )

        avg_psnr, avg_ssim = sr_tracker.compute()
        bic_psnr, bic_ssim = bicubic_tracker.compute()
        avg_time = float(np.mean(processing_times))

        results = {
            "psnr": round(avg_psnr, 4),
            "ssim": round(avg_ssim, 4),
            "bicubic_psnr": round(bic_psnr, 4),
            "bicubic_ssim": round(bic_ssim, 4),
            "avg_time_sec": round(avg_time, 4),
            "fps": round(1.0 / avg_time if avg_time > 0 else 0.0, 4),
            "num_images": len(dataset),
            "images": per_image,
        }

        self.logger.info(
            f"{dataset_name}: ESRGAN PSNR={avg_psnr:.2f} dB (SSIM={avg_ssim:.4f}) | "
            f"Bicubic PSNR={bic_psnr:.2f} dB (SSIM={bic_ssim:.4f})"
        )
        return results

    def _save_comparison(
        self,
        lr_img: torch.Tensor,
        sr_img: torch.Tensor,
        hr_img: torch.Tensor,
        output_path: Path,
    ):
        lr_np = _tensor_to_uint8_rgb(lr_img)
        sr_np = _tensor_to_uint8_rgb(sr_img)
        hr_np = _tensor_to_uint8_rgb(hr_img)
        lr_resized = cv2.resize(lr_np, (sr_np.shape[1], sr_np.shape[0]), interpolation=cv2.INTER_CUBIC)
        comparison = np.hstack([lr_resized, sr_np, hr_np])
        output_path.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(comparison).save(output_path)

    def evaluate_all(self) -> Dict[str, Dict]:
        if self.args.dataset_dir:
            name = self.args.dataset or Path(self.args.dataset_dir).name
            res = self.evaluate_directory(Path(self.args.dataset_dir), name)
            all_results = {name: res} if res else {}
        else:
            test_datasets = self.config["evaluation"].get("test_datasets", [])
            all_results = {}
            for dataset_name in test_datasets:
                res = self.evaluate_dataset(dataset_name)
                if res:
                    all_results[dataset_name] = res

        yaml_file = self.output_dir / "evaluation_results.yaml"
        json_file = self.output_dir / "evaluation_results.json"
        with open(yaml_file, "w") as f:
            yaml.safe_dump(all_results, f, default_flow_style=False)
        with open(json_file, "w") as f:
            json.dump(all_results, f, indent=2)

        self.logger.info(f"Results saved to {yaml_file} and {json_file}")
        return all_results


def parse_args():
    parser = argparse.ArgumentParser(description="VisionUpscale ESRGAN Evaluation")
    parser.add_argument("--config", type=str, default="config.yaml")
    parser.add_argument("--checkpoint", type=str, required=True)
    parser.add_argument("--output", type=str, default="outputs/evaluation")
    parser.add_argument("--dataset", type=str, default=None)
    parser.add_argument("--dataset-dir", type=str, default=None)
    parser.add_argument("--save-images", action="store_true")
    return parser.parse_args()


def main():
    args = parse_args()
    with open(args.config, "r") as f:
        config = yaml.safe_load(f)
    evaluator = ESRGANEvaluator(config, args)
    evaluator.evaluate_all()


if __name__ == "__main__":
    main()
