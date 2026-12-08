#!/usr/bin/env python3
"""
VisionUpscale ONNX Export Script
=================================
Export trained PyTorch ESRGAN model to a self-contained ONNX file for browser
deployment with ONNX Runtime Web, and test inference across multiple input sizes.
"""

import argparse
from pathlib import Path
from typing import Dict

import yaml
import torch
import torch.nn as nn
import onnx
import onnxruntime as ort
import numpy as np

from evaluate import load_checkpoint_into_generator
from models.generator import build_generator
from utils.helpers import setup_logger


class ONNXExporter:
    """Export ESRGAN model to a single-file ONNX artifact."""

    def __init__(self, config: Dict, args: argparse.Namespace):
        self.config = config
        self.args = args
        self.logger = setup_logger("visionupscale_export")
        self.device = torch.device("cuda" if torch.cuda.is_available() and not args.cpu else "cpu")
        self.model = self._load_model()
        self.logger.info("ONNX Exporter initialized successfully")

    def _load_model(self) -> nn.Module:
        self.logger.info(f"Loading model from {self.args.checkpoint}")
        model = build_generator(self.config).to(self.device)
        return load_checkpoint_into_generator(model, self.args.checkpoint, self.device)

    def export(self) -> str:
        self.logger.info("Starting ONNX export...")
        self.model.eval()

        onnx_cfg = self.config.get("onnx", {})
        opset_version = onnx_cfg.get("opset_version", 17)
        default_shape = onnx_cfg.get("input_shape", [1, 3, 64, 64])
        dummy_input = torch.randn(*default_shape, device=self.device)

        dynamic_axes = onnx_cfg.get("dynamic_axes", {
            "input": {0: "batch_size", 2: "height", 3: "width"},
            "output": {0: "batch_size", 2: "height_4x", 3: "width_4x"},
        })

        output_path = Path(self.args.output)
        output_path.parent.mkdir(parents=True, exist_ok=True)

        torch.onnx.export(
            self.model,
            dummy_input,
            str(output_path),
            export_params=True,
            opset_version=opset_version,
            do_constant_folding=True,
            input_names=["input"],
            output_names=["output"],
            dynamic_axes=dynamic_axes,
            dynamo=False,
        )

        # Ensure weights are embedded in the single .onnx file (no external .data sidecar)
        onnx_model = onnx.load(str(output_path), load_external_data=True)
        onnx.save_model(onnx_model, str(output_path), save_as_external_data=False)
        sidecar = Path(str(output_path) + ".data")
        if sidecar.exists():
            sidecar.unlink()

        self._verify_onnx_model(str(output_path))

        if self.args.fp16:
            self._convert_to_fp16(output_path)

        model_size = output_path.stat().st_size / (1024 * 1024)
        self.logger.info(f"Exported single-file ONNX size: {model_size:.2f} MB")
        return str(output_path)

    def _verify_onnx_model(self, onnx_path: str):
        self.logger.info("Verifying ONNX model...")
        onnx_model = onnx.load(onnx_path)
        onnx.checker.check_model(onnx_model)
        self.logger.info(
            f"ONNX model verified (opset={onnx_model.opset_import[0].version}, "
            f"producer={onnx_model.producer_name})"
        )

    def _convert_to_fp16(self, onnx_path: Path):
        self.logger.info("Converting to FP16...")
        try:
            from onnxconverter_common import float16
        except ImportError:
            self.logger.warning("onnxconverter-common not installed. Skipping FP16 conversion.")
            return

        onnx_model = onnx.load(str(onnx_path))
        fp16_model = float16.convert_float_to_float16(onnx_model, keep_io_types=True)
        fp16_path = onnx_path.parent / f"{onnx_path.stem}_fp16{onnx_path.suffix}"
        onnx.save(fp16_model, str(fp16_path))
        self.logger.info(f"FP16 model saved to {fp16_path}")

    def test_onnx_inference(self, onnx_path: str):
        self.logger.info("Testing ONNX Runtime inference & numerical parity with PyTorch...")
        sess_options = ort.SessionOptions()
        sess_options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        providers = ["CPUExecutionProvider"]
        session = ort.InferenceSession(onnx_path, sess_options, providers=providers)

        test_shapes = self.config.get("onnx", {}).get("test_inputs", [
            [1, 3, 64, 64],
            [1, 3, 96, 128],
        ])
        scale_factor = self.config.get("scale_factor", 4)

        for shape in test_shapes:
            x_np = np.random.rand(*shape).astype(np.float32)
            with torch.no_grad():
                pt_out = self.model(torch.from_numpy(x_np).to(self.device)).cpu().numpy()

            input_name = session.get_inputs()[0].name
            output_name = session.get_outputs()[0].name
            ort_out = session.run([output_name], {input_name: x_np})[0]

            expected_shape = (shape[0], 3, shape[2] * scale_factor, shape[3] * scale_factor)
            assert ort_out.shape == expected_shape, f"Shape mismatch: {ort_out.shape} vs {expected_shape}"
            max_diff = float(np.max(np.abs(pt_out - ort_out)))
            self.logger.info(f"  Input {shape} -> Output {ort_out.shape}, max PyTorch/ONNX diff={max_diff:.2e}")


def parse_args():
    parser = argparse.ArgumentParser(description="Export ESRGAN to ONNX")
    parser.add_argument("--config", type=str, default="config.yaml")
    parser.add_argument("--checkpoint", type=str, required=True)
    parser.add_argument("--output", type=str, default="outputs/visionupscale_4x.onnx")
    parser.add_argument("--fp16", action="store_true")
    parser.add_argument("--test", action="store_true")
    parser.add_argument("--cpu", action="store_true")
    return parser.parse_args()


def main():
    args = parse_args()
    with open(args.config, "r") as f:
        config = yaml.safe_load(f)

    exporter = ONNXExporter(config, args)
    onnx_path = exporter.export()
    if args.test:
        exporter.test_onnx_inference(onnx_path)
    print(f"\nONNX export completed successfully: {onnx_path}")


if __name__ == "__main__":
    main()
