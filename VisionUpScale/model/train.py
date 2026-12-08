#!/usr/bin/env python3
"""
VisionUpscale ESRGAN Training Script
====================================
Complete training pipeline for Enhanced Super-Resolution GAN with:
- Two-phase training (PSNR pre-training + GAN training)
- Mixed precision training with automatic scaling (CUDA)
- TensorBoard logging and curve plotting
- Learning rate scheduling and gradient clipping
- Automatic checkpointing and early stopping
- Multi-GPU DistributedDataParallel support
"""

import argparse
from pathlib import Path
from typing import Dict

import yaml
import torch
import torch.nn as nn
import torch.optim as optim
import torch.distributed as dist
from torch.nn.parallel import DistributedDataParallel as DDP

from models.generator import build_generator
from models.discriminator import build_discriminator
from datasets.div2k_dataset import build_dataloaders
from utils.losses import ESRGANGeneratorLoss, RelativeAdversarialLoss
from utils.metrics import MetricTracker
from utils.helpers import (
    setup_logger, set_seed, get_device, count_parameters,
    CheckpointManager, EarlyStopping, plot_loss_curves, plot_metrics_curves,
)


class ESRGANTrainer:
    """
    Complete ESRGAN Training Pipeline.

    Implements two-phase training:
    1. PSNR pre-training (L1 pixel loss only)
    2. GAN training (L1 + VGG19 perceptual + Relativistic GAN losses)
    """

    def __init__(self, config: Dict, args: argparse.Namespace):
        self.config = config
        self.args = args

        self.device = get_device()
        self.is_distributed = args.distributed
        self.local_rank = args.local_rank if args.distributed else 0
        self.world_size = args.world_size if args.distributed else 1

        output_dir = Path(config.get("output_dir", "./outputs"))
        log_dir = output_dir / "logs"
        log_dir.mkdir(parents=True, exist_ok=True)
        self.output_dir = output_dir

        self.logger = setup_logger(
            "visionupscale",
            log_file=str(log_dir / "training.log"),
        )

        tb_enabled = config.get("training", {}).get("tensorboard", False)
        if tb_enabled and self.local_rank == 0:
            from torch.utils.tensorboard import SummaryWriter
            tb_dir = output_dir / "tensorboard"
            self.writer = SummaryWriter(tb_dir)
        else:
            self.writer = None

        self._build_models()
        self._build_optimizers()
        self._build_loss_functions()
        self._build_dataloaders()
        self._setup_training_utils()

        self.start_epoch = 0
        self.global_step = 0
        self.best_psnr = 0.0

        self.use_amp = bool(config.get("mixed_precision", True) and self.device.type == "cuda")
        self.scaler = torch.amp.GradScaler("cuda", enabled=self.use_amp)

        self.logger.info("ESRGAN Trainer initialized successfully")
        self._log_model_info()

    def _build_models(self):
        self.logger.info("Building models...")
        self.generator = build_generator(self.config).to(self.device)
        self.discriminator = build_discriminator(self.config).to(self.device)

        if self.is_distributed:
            self.generator = DDP(
                self.generator,
                device_ids=[self.local_rank],
                output_device=self.local_rank,
            )
            self.discriminator = DDP(
                self.discriminator,
                device_ids=[self.local_rank],
                output_device=self.local_rank,
            )

    def _build_optimizers(self):
        train_cfg = self.config["training"]
        pretrain_lr = train_cfg["pretrain"]["lr"]
        gan_cfg = train_cfg["gan"]

        self.pretrain_optimizer = optim.Adam(
            self.generator.parameters(),
            lr=pretrain_lr,
            betas=(0.9, 0.999),
            eps=1e-8,
        )

        self.g_optimizer = optim.Adam(
            self.generator.parameters(),
            lr=gan_cfg["generator_lr"],
            betas=(0.9, 0.999),
            eps=1e-8,
        )

        self.d_optimizer = optim.Adam(
            self.discriminator.parameters(),
            lr=gan_cfg["discriminator_lr"],
            betas=(0.9, 0.999),
            eps=1e-8,
        )

        scheduler_cfg = gan_cfg["scheduler"]
        if scheduler_cfg["type"] == "MultiStepLR":
            self.g_scheduler = optim.lr_scheduler.MultiStepLR(
                self.g_optimizer,
                milestones=scheduler_cfg["milestones"],
                gamma=scheduler_cfg["gamma"],
            )
            self.d_scheduler = optim.lr_scheduler.MultiStepLR(
                self.d_optimizer,
                milestones=scheduler_cfg["milestones"],
                gamma=scheduler_cfg["gamma"],
            )
        elif scheduler_cfg["type"] == "CosineAnnealingLR":
            self.g_scheduler = optim.lr_scheduler.CosineAnnealingLR(
                self.g_optimizer,
                T_max=gan_cfg["epochs"],
            )
            self.d_scheduler = optim.lr_scheduler.CosineAnnealingLR(
                self.d_optimizer,
                T_max=gan_cfg["epochs"],
            )
        else:
            self.g_scheduler = None
            self.d_scheduler = None

    def _build_loss_functions(self):
        loss_cfg = self.config["training"]["loss"]
        self.g_loss_fn = ESRGANGeneratorLoss(
            pixel_weight=loss_cfg["pixel_weight"],
            perceptual_weight=loss_cfg["perceptual_weight"],
            adversarial_weight=loss_cfg["adversarial_weight"],
        ).to(self.device)
        self.d_loss_fn = RelativeAdversarialLoss().to(self.device)
        self.psnr_loss_fn = nn.L1Loss().to(self.device)

    def _build_dataloaders(self):
        self.train_loader, self.val_loader = build_dataloaders(self.config)
        self.logger.info("Dataset loaded:")
        self.logger.info(f"  Training samples: {len(self.train_loader.dataset)}")
        self.logger.info(f"  Validation samples: {len(self.val_loader.dataset)}")
        self.logger.info(f"  Batch size: {self.train_loader.batch_size}")

    def _setup_training_utils(self):
        checkpoint_dir = Path(self.config["training"].get("checkpoint_dir", self.output_dir / "checkpoints"))
        self.checkpoint_manager = CheckpointManager(
            checkpoint_dir=str(checkpoint_dir),
            experiment_name=self.config.get("experiment_name", "esrgan"),
            monitor="val_psnr",
            mode="max",
        )

        early_stop_cfg = self.config["training"]["early_stopping"]
        if early_stop_cfg["enabled"]:
            self.early_stopping = EarlyStopping(
                patience=early_stop_cfg["patience"],
                monitor=early_stop_cfg["monitor"],
                mode=early_stop_cfg["mode"],
                min_delta=early_stop_cfg.get("min_delta", 1e-4),
            )
        else:
            self.early_stopping = None

        self.metric_tracker = MetricTracker()
        self.history = {
            "g_loss": [],
            "d_loss": [],
            "val_psnr": [],
            "val_ssim": [],
        }

    def _log_model_info(self):
        gen_params = count_parameters(self.generator)
        disc_params = count_parameters(self.discriminator)
        self.logger.info("Model Information:")
        self.logger.info(f"  Generator parameters: {gen_params:,}")
        self.logger.info(f"  Discriminator parameters: {disc_params:,}")
        self.logger.info(f"  Total parameters: {gen_params + disc_params:,}")
        self.logger.info(f"  Device: {self.device}")
        self.logger.info(f"  Mixed precision: {self.use_amp}")

    @torch.no_grad()
    def _validate(self) -> Dict[str, float]:
        self.generator.eval()
        self.metric_tracker.reset()

        for lr_imgs, hr_imgs in self.val_loader:
            lr_imgs = lr_imgs.to(self.device, non_blocking=True)
            hr_imgs = hr_imgs.to(self.device, non_blocking=True)
            with torch.amp.autocast(self.device.type, enabled=self.use_amp):
                sr_imgs = self.generator(lr_imgs)
            self.metric_tracker.update(sr_imgs.float(), hr_imgs.float())

        avg_psnr, avg_ssim = self.metric_tracker.compute()
        self.generator.train()
        return {"val_psnr": avg_psnr, "val_ssim": avg_ssim}

    def _train_psnr_phase(self):
        epochs = self.config["training"]["pretrain"]["epochs"]
        save_every = self.config["training"].get("save_checkpoint_every", 10)
        clip_norm = self.config["training"].get("clip_grad_norm", 10.0)

        self.logger.info(f"Phase 1: PSNR pre-training for {epochs} epochs")
        self.generator.train()

        for epoch in range(1, epochs + 1):
            running_loss = 0.0
            for lr_imgs, hr_imgs in self.train_loader:
                lr_imgs = lr_imgs.to(self.device, non_blocking=True)
                hr_imgs = hr_imgs.to(self.device, non_blocking=True)

                self.pretrain_optimizer.zero_grad(set_to_none=True)
                with torch.amp.autocast(self.device.type, enabled=self.use_amp):
                    sr_imgs = self.generator(lr_imgs)
                    loss = self.psnr_loss_fn(sr_imgs, hr_imgs)

                self.scaler.scale(loss).backward()
                if clip_norm > 0:
                    self.scaler.unscale_(self.pretrain_optimizer)
                    nn.utils.clip_grad_norm_(self.generator.parameters(), clip_norm)
                self.scaler.step(self.pretrain_optimizer)
                self.scaler.update()

                running_loss += loss.item()
                self.global_step += 1

            avg_loss = running_loss / max(1, len(self.train_loader))
            val_metrics = self._validate()
            self.history["val_psnr"].append(val_metrics["val_psnr"])
            self.history["val_ssim"].append(val_metrics["val_ssim"])

            if self.local_rank == 0:
                self.logger.info(
                    f"[Pretrain {epoch}/{epochs}] L1={avg_loss:.4f} "
                    f"Val PSNR={val_metrics['val_psnr']:.2f} dB "
                    f"Val SSIM={val_metrics['val_ssim']:.4f}"
                )
                if self.writer:
                    self.writer.add_scalar("Pretrain/L1_Loss", avg_loss, epoch)
                    self.writer.add_scalar("Pretrain/Val_PSNR", val_metrics["val_psnr"], epoch)
                    self.writer.add_scalar("Pretrain/Val_SSIM", val_metrics["val_ssim"], epoch)

                self.checkpoint_manager.save(
                    epoch=epoch,
                    generator=self.generator,
                    discriminator=self.discriminator,
                    g_optimizer=self.pretrain_optimizer,
                    d_optimizer=self.d_optimizer,
                    metrics=val_metrics,
                    save_periodic=(epoch % save_every == 0),
                )

    def _train_gan_phase(self):
        epochs = self.config["training"]["gan"]["epochs"]
        save_every = self.config["training"].get("save_checkpoint_every", 10)
        clip_norm = self.config["training"].get("clip_grad_norm", 10.0)

        self.logger.info(f"Phase 2: GAN training for {epochs} epochs")
        self.generator.train()
        self.discriminator.train()

        for epoch in range(1, epochs + 1):
            g_loss_sum = 0.0
            d_loss_sum = 0.0

            for lr_imgs, hr_imgs in self.train_loader:
                lr_imgs = lr_imgs.to(self.device, non_blocking=True)
                hr_imgs = hr_imgs.to(self.device, non_blocking=True)

                # 1. Update Discriminator
                self.d_optimizer.zero_grad(set_to_none=True)
                with torch.amp.autocast(self.device.type, enabled=self.use_amp):
                    with torch.no_grad():
                        fake_imgs = self.generator(lr_imgs)
                    real_logits = self.discriminator(hr_imgs)
                    fake_logits = self.discriminator(fake_imgs.detach())
                    d_loss = self.d_loss_fn.discriminator_loss(real_logits, fake_logits)

                self.scaler.scale(d_loss).backward()
                self.scaler.step(self.d_optimizer)
                self.scaler.update()

                # 2. Update Generator
                self.g_optimizer.zero_grad(set_to_none=True)
                with torch.amp.autocast(self.device.type, enabled=self.use_amp):
                    fake_imgs = self.generator(lr_imgs)
                    real_logits = self.discriminator(hr_imgs).detach()
                    fake_logits = self.discriminator(fake_imgs)
                    g_loss, _ = self.g_loss_fn(fake_imgs, hr_imgs, real_logits, fake_logits)

                self.scaler.scale(g_loss).backward()
                if clip_norm > 0:
                    self.scaler.unscale_(self.g_optimizer)
                    nn.utils.clip_grad_norm_(self.generator.parameters(), clip_norm)
                self.scaler.step(self.g_optimizer)
                self.scaler.update()

                g_loss_sum += g_loss.item()
                d_loss_sum += d_loss.item()
                self.global_step += 1

            if self.g_scheduler:
                self.g_scheduler.step()
            if self.d_scheduler:
                self.d_scheduler.step()

            n_batches = max(1, len(self.train_loader))
            avg_g = g_loss_sum / n_batches
            avg_d = d_loss_sum / n_batches
            val_metrics = self._validate()

            self.history["g_loss"].append(avg_g)
            self.history["d_loss"].append(avg_d)
            self.history["val_psnr"].append(val_metrics["val_psnr"])
            self.history["val_ssim"].append(val_metrics["val_ssim"])

            if self.local_rank == 0:
                self.logger.info(
                    f"[GAN {epoch}/{epochs}] G={avg_g:.4f} D={avg_d:.4f} "
                    f"Val PSNR={val_metrics['val_psnr']:.2f} dB "
                    f"Val SSIM={val_metrics['val_ssim']:.4f}"
                )
                if self.writer:
                    self.writer.add_scalar("GAN/G_Loss", avg_g, epoch)
                    self.writer.add_scalar("GAN/D_Loss", avg_d, epoch)
                    self.writer.add_scalar("GAN/Val_PSNR", val_metrics["val_psnr"], epoch)
                    self.writer.add_scalar("GAN/Val_SSIM", val_metrics["val_ssim"], epoch)

                self.checkpoint_manager.save(
                    epoch=epoch,
                    generator=self.generator,
                    discriminator=self.discriminator,
                    g_optimizer=self.g_optimizer,
                    d_optimizer=self.d_optimizer,
                    metrics=val_metrics,
                    save_periodic=(epoch % save_every == 0),
                )

            if self.early_stopping and self.early_stopping.step(val_metrics):
                self.logger.info(f"Early stopping triggered at GAN epoch {epoch}")
                break

        if self.local_rank == 0 and self.history["g_loss"]:
            plot_loss_curves(
                self.history["g_loss"],
                self.history["d_loss"],
                str(self.output_dir / "logs" / "loss_curves.png"),
            )
            plot_metrics_curves(
                self.history["val_psnr"],
                self.history["val_ssim"],
                str(self.output_dir / "logs" / "metrics_curves.png"),
            )

    def train(self):
        self.logger.info("Starting ESRGAN training...")
        if self.config["training"]["pretrain"]["enabled"]:
            self._train_psnr_phase()
        self._train_gan_phase()
        if self.writer:
            self.writer.close()
        self.logger.info("Training completed successfully!")


def parse_args():
    parser = argparse.ArgumentParser(description="VisionUpscale ESRGAN Training")
    parser.add_argument("--config", type=str, default="config.yaml")
    parser.add_argument("--resume", type=str, default=None)
    parser.add_argument("--gpus", type=str, default="0")
    parser.add_argument("--debug", action="store_true")
    parser.add_argument("--distributed", action="store_true")
    parser.add_argument("--local-rank", type=int, default=0)
    parser.add_argument("--world-size", type=int, default=1)
    return parser.parse_args()


def main():
    args = parse_args()
    with open(args.config, "r") as f:
        config = yaml.safe_load(f)

    set_seed(config.get("seed", 42))

    if args.distributed:
        dist.init_process_group(backend="nccl")
        torch.cuda.set_device(args.local_rank)

    if args.debug:
        config["training"]["pretrain"]["epochs"] = 2
        config["training"]["gan"]["epochs"] = 3
        config["dataset"]["num_workers"] = 0
        print("Debug mode enabled - using reduced epochs and single worker")

    trainer = ESRGANTrainer(config, args)

    if args.resume:
        trainer.checkpoint_manager.load(
            args.resume,
            trainer.generator,
            trainer.discriminator,
            trainer.g_optimizer,
            trainer.d_optimizer,
            str(trainer.device),
        )

    try:
        trainer.train()
    except KeyboardInterrupt:
        print("\nTraining interrupted by user")
        if trainer.writer:
            trainer.writer.close()
    finally:
        if args.distributed:
            dist.destroy_process_group()


if __name__ == "__main__":
    main()
