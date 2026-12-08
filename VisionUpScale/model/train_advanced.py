#!/usr/bin/env python3
"""
VisionUpscale ESRGAN Advanced Training Script
=============================================
Complete distributed-ready two-phase ESRGAN training pipeline aligned with
model/config.yaml, models/, datasets/, and utils/.
"""

import argparse
from datetime import datetime
from pathlib import Path

import yaml
import torch
import torch.optim as optim
import torch.distributed as dist
import torch.multiprocessing as mp
from torch.utils.data import DataLoader
from torch.nn.parallel import DistributedDataParallel as DDP

from models.generator import build_generator
from models.discriminator import build_discriminator
from datasets.div2k_dataset import DIV2KDataset
from utils.losses import PixelLoss, VGGPerceptualLoss, RelativeAdversarialLoss
from utils.metrics import compute_psnr, compute_ssim
from utils.helpers import (
    setup_logger,
    set_seed,
    count_parameters,
)


class ESRGANTrainer:
    """Complete ESRGAN trainer with two-phase training strategy."""

    def __init__(self, config, device, rank=0, world_size=1):
        self.config = config
        self.device = device
        self.rank = rank
        self.world_size = world_size
        self.is_master = rank == 0

        train_cfg = config["training"]
        self.checkpoint_dir = Path(train_cfg.get("checkpoint_dir", "./checkpoints"))
        self.log_dir = Path(train_cfg.get("log_dir", "./logs"))
        self.results_dir = Path(config["evaluation"].get("results_dir", "./outputs/evaluation"))

        if self.is_master:
            self.checkpoint_dir.mkdir(parents=True, exist_ok=True)
            self.log_dir.mkdir(parents=True, exist_ok=True)
            self.results_dir.mkdir(parents=True, exist_ok=True)
            self.logger = setup_logger(
                "visionupscale_advanced",
                log_file=str(self.log_dir / f"train_{datetime.now():%Y%m%d_%H%M%S}.log"),
            )
            self.logger.info(f"Initializing ESRGAN Trainer on {device}")
        else:
            self.logger = setup_logger("visionupscale_advanced_worker")

        self._init_models()
        self._init_losses()
        self._init_optimizers()
        self._init_schedulers()

        self.current_epoch = 0
        self.best_psnr = 0.0
        self.best_ssim = 0.0

        self.use_mixed_precision = bool(
            config.get("mixed_precision", True) and self.device.type == "cuda"
        )
        self.scaler = torch.amp.GradScaler("cuda", enabled=self.use_mixed_precision)

        if self.is_master and train_cfg.get("tensorboard", False):
            from torch.utils.tensorboard import SummaryWriter
            self.writer = SummaryWriter(self.log_dir / "tensorboard")
        else:
            self.writer = None

    def _init_models(self):
        self.generator = build_generator(self.config).to(self.device)
        self.discriminator = build_discriminator(self.config).to(self.device)

        if self.world_size > 1:
            self.generator = DDP(self.generator, device_ids=[self.rank])
            self.discriminator = DDP(self.discriminator, device_ids=[self.rank])

        if self.is_master:
            g_params = count_parameters(self.generator)
            d_params = count_parameters(self.discriminator)
            self.logger.info(f"Generator parameters: {g_params:,}")
            self.logger.info(f"Discriminator parameters: {d_params:,}")
            self.logger.info(f"Total parameters: {g_params + d_params:,}")

    def _init_losses(self):
        loss_weights = self.config["training"]["loss"]
        self.pixel_loss = PixelLoss().to(self.device)
        self.pixel_weight = loss_weights["pixel_weight"]

        self.perceptual_loss = VGGPerceptualLoss().to(self.device)
        self.perceptual_weight = loss_weights["perceptual_weight"]

        self.adversarial_loss = RelativeAdversarialLoss().to(self.device)
        self.adversarial_weight = loss_weights["adversarial_weight"]

    def _init_optimizers(self):
        train_cfg = self.config["training"]
        self.optimizer_g = optim.Adam(
            self.generator.parameters(),
            lr=train_cfg["pretrain"]["lr"],
            betas=(0.9, 0.999),
        )
        self.optimizer_d = optim.Adam(
            self.discriminator.parameters(),
            lr=train_cfg["gan"]["discriminator_lr"],
            betas=(0.9, 0.999),
        )

    def _init_schedulers(self):
        sched_cfg = self.config["training"]["gan"]["scheduler"]
        if sched_cfg["type"] == "MultiStepLR":
            self.scheduler_g = optim.lr_scheduler.MultiStepLR(
                self.optimizer_g,
                milestones=sched_cfg["milestones"],
                gamma=sched_cfg["gamma"],
            )
            self.scheduler_d = optim.lr_scheduler.MultiStepLR(
                self.optimizer_d,
                milestones=sched_cfg["milestones"],
                gamma=sched_cfg["gamma"],
            )
        else:
            t_max = self.config["training"]["gan"]["epochs"]
            self.scheduler_g = optim.lr_scheduler.CosineAnnealingLR(self.optimizer_g, T_max=t_max)
            self.scheduler_d = optim.lr_scheduler.CosineAnnealingLR(self.optimizer_d, T_max=t_max)

    def _create_dataloaders(self):
        ds_cfg = self.config["dataset"]
        train_dataset = DIV2KDataset(
            hr_dir=ds_cfg["train_hr_dir"],
            lr_dir=ds_cfg.get("train_lr_dir"),
            patch_size=ds_cfg["patch_size"],
            scale_factor=ds_cfg["scale_factor"],
            split="train",
            augmentation=ds_cfg["augmentation"],
        )
        val_dataset = DIV2KDataset(
            hr_dir=ds_cfg["val_hr_dir"],
            lr_dir=ds_cfg.get("val_lr_dir"),
            patch_size=ds_cfg["patch_size"],
            scale_factor=ds_cfg["scale_factor"],
            split="val",
            augmentation=False,
        )

        train_sampler = (
            torch.utils.data.distributed.DistributedSampler(
                train_dataset, num_replicas=self.world_size, rank=self.rank, shuffle=True
            )
            if self.world_size > 1
            else None
        )
        val_sampler = (
            torch.utils.data.distributed.DistributedSampler(
                val_dataset, num_replicas=self.world_size, rank=self.rank, shuffle=False
            )
            if self.world_size > 1
            else None
        )

        pin = ds_cfg.get("pin_memory", False) and self.device.type == "cuda"
        workers = ds_cfg.get("num_workers", 0)

        self.train_loader = DataLoader(
            train_dataset,
            batch_size=ds_cfg["batch_size"]["train"],
            shuffle=(train_sampler is None),
            sampler=train_sampler,
            num_workers=workers,
            pin_memory=pin,
        )
        self.val_loader = DataLoader(
            val_dataset,
            batch_size=ds_cfg["batch_size"]["val"],
            shuffle=False,
            sampler=val_sampler,
            num_workers=workers,
            pin_memory=pin,
        )

    def train_phase1(self, num_epochs):
        self.generator.train()
        clip_norm = self.config["training"].get("clip_grad_norm", 10.0)
        save_every = self.config["training"].get("save_checkpoint_every", 10)

        for _ in range(num_epochs):
            epoch = self.current_epoch
            self.current_epoch += 1
            if self.world_size > 1:
                self.train_loader.sampler.set_epoch(epoch)

            total_loss = 0.0
            for lr_images, hr_images in self.train_loader:
                lr_images = lr_images.to(self.device, non_blocking=True)
                hr_images = hr_images.to(self.device, non_blocking=True)

                self.optimizer_g.zero_grad(set_to_none=True)
                with torch.amp.autocast(self.device.type, enabled=self.use_mixed_precision):
                    sr_images = self.generator(lr_images)
                    loss = self.pixel_loss(sr_images, hr_images)

                self.scaler.scale(loss).backward()
                if clip_norm > 0:
                    self.scaler.unscale_(self.optimizer_g)
                    torch.nn.utils.clip_grad_norm_(self.generator.parameters(), clip_norm)
                self.scaler.step(self.optimizer_g)
                self.scaler.update()
                total_loss += loss.item()

            val_metrics = self._validate()
            if self.is_master:
                avg_loss = total_loss / max(1, len(self.train_loader))
                self.logger.info(
                    f"[Phase1 Epoch {self.current_epoch}] Loss={avg_loss:.4f} "
                    f"Val PSNR={val_metrics['psnr']:.2f} dB SSIM={val_metrics['ssim']:.4f}"
                )
                if val_metrics["psnr"] > self.best_psnr:
                    self.best_psnr = val_metrics["psnr"]
                    self._save_checkpoint("phase1_best.pth")
                if self.current_epoch % save_every == 0:
                    self._save_checkpoint(f"phase1_epoch_{self.current_epoch}.pth")

    def train_phase2(self, num_epochs):
        self.generator.train()
        self.discriminator.train()
        clip_norm = self.config["training"].get("clip_grad_norm", 10.0)
        save_every = self.config["training"].get("save_checkpoint_every", 10)

        for _ in range(num_epochs):
            epoch = self.current_epoch
            self.current_epoch += 1
            if self.world_size > 1:
                self.train_loader.sampler.set_epoch(epoch)

            total_g, total_d = 0.0, 0.0
            for lr_images, hr_images in self.train_loader:
                lr_images = lr_images.to(self.device, non_blocking=True)
                hr_images = hr_images.to(self.device, non_blocking=True)

                # Discriminator step
                self.optimizer_d.zero_grad(set_to_none=True)
                with torch.amp.autocast(self.device.type, enabled=self.use_mixed_precision):
                    with torch.no_grad():
                        fake_images = self.generator(lr_images)
                    pred_real = self.discriminator(hr_images)
                    pred_fake = self.discriminator(fake_images.detach())
                    loss_d = self.adversarial_loss.discriminator_loss(pred_real, pred_fake)

                self.scaler.scale(loss_d).backward()
                self.scaler.step(self.optimizer_d)
                self.scaler.update()

                # Generator step
                self.optimizer_g.zero_grad(set_to_none=True)
                with torch.amp.autocast(self.device.type, enabled=self.use_mixed_precision):
                    fake_images = self.generator(lr_images)
                    l_pixel = self.pixel_loss(fake_images, hr_images) * self.pixel_weight
                    l_perc = self.perceptual_loss(fake_images, hr_images) * self.perceptual_weight
                    pred_fake = self.discriminator(fake_images)
                    pred_real = self.discriminator(hr_images).detach()
                    l_adv = self.adversarial_loss.generator_loss(pred_real, pred_fake) * self.adversarial_weight
                    loss_g = l_pixel + l_perc + l_adv

                self.scaler.scale(loss_g).backward()
                if clip_norm > 0:
                    self.scaler.unscale_(self.optimizer_g)
                    torch.nn.utils.clip_grad_norm_(self.generator.parameters(), clip_norm)
                self.scaler.step(self.optimizer_g)
                self.scaler.update()

                total_g += loss_g.item()
                total_d += loss_d.item()

            self.scheduler_g.step()
            self.scheduler_d.step()
            val_metrics = self._validate()

            if self.is_master:
                n = max(1, len(self.train_loader))
                self.logger.info(
                    f"[Phase2 Epoch {self.current_epoch}] G={total_g/n:.4f} D={total_d/n:.4f} "
                    f"Val PSNR={val_metrics['psnr']:.2f} dB SSIM={val_metrics['ssim']:.4f}"
                )
                if val_metrics["psnr"] > self.best_psnr:
                    self.best_psnr = val_metrics["psnr"]
                    self.best_ssim = val_metrics["ssim"]
                    self._save_checkpoint("phase2_best.pth")
                if self.current_epoch % save_every == 0:
                    self._save_checkpoint(f"phase2_epoch_{self.current_epoch}.pth")

    @torch.no_grad()
    def _validate(self):
        self.generator.eval()
        psnr_sum, ssim_sum, count = 0.0, 0.0, 0
        for lr_images, hr_images in self.val_loader:
            lr_images = lr_images.to(self.device, non_blocking=True)
            hr_images = hr_images.to(self.device, non_blocking=True)
            sr_images = self.generator(lr_images)
            for i in range(sr_images.shape[0]):
                psnr_sum += compute_psnr(sr_images[i], hr_images[i])
                ssim_sum += compute_ssim(sr_images[i], hr_images[i])
                count += 1
        self.generator.train()
        return {"psnr": psnr_sum / max(1, count), "ssim": ssim_sum / max(1, count)}

    def _save_checkpoint(self, filename):
        gen_state = self.generator.module.state_dict() if isinstance(self.generator, DDP) else self.generator.state_dict()
        disc_state = self.discriminator.module.state_dict() if isinstance(self.discriminator, DDP) else self.discriminator.state_dict()
        checkpoint = {
            "epoch": self.current_epoch,
            "generator": gen_state,
            "discriminator": disc_state,
            "best_psnr": self.best_psnr,
            "best_ssim": self.best_ssim,
            "config": self.config,
        }
        torch.save(checkpoint, self.checkpoint_dir / filename)

    def _load_checkpoint(self, checkpoint_path):
        checkpoint = torch.load(checkpoint_path, map_location=self.device)
        state = checkpoint.get("generator", checkpoint.get("generator_state_dict", checkpoint))
        if isinstance(self.generator, DDP):
            self.generator.module.load_state_dict(state)
        else:
            self.generator.load_state_dict(state)
        self.current_epoch = checkpoint.get("epoch", 0)
        self.best_psnr = checkpoint.get("best_psnr", 0.0)
        self.best_ssim = checkpoint.get("best_ssim", 0.0)

    def train(self, resume_from=None):
        if resume_from is not None:
            self._load_checkpoint(resume_from)
        self._create_dataloaders()

        phase1_epochs = self.config["training"]["pretrain"]["epochs"] if self.config["training"]["pretrain"]["enabled"] else 0
        phase2_epochs = self.config["training"]["gan"]["epochs"]

        if self.current_epoch < phase1_epochs:
            self.train_phase1(phase1_epochs - self.current_epoch)

        for pg in self.optimizer_g.param_groups:
            pg["lr"] = self.config["training"]["gan"]["generator_lr"]
        for pg in self.optimizer_d.param_groups:
            pg["lr"] = self.config["training"]["gan"]["discriminator_lr"]

        if self.current_epoch < phase1_epochs + phase2_epochs:
            self.train_phase2((phase1_epochs + phase2_epochs) - self.current_epoch)

        if self.is_master:
            self._save_checkpoint("final_model.pth")
            if self.writer:
                self.writer.close()


def main_worker(rank, world_size, config, args):
    if world_size > 1:
        dist.init_process_group("nccl", rank=rank, world_size=world_size)
    if torch.cuda.is_available() and not args.cpu:
        device = torch.device(f"cuda:{rank}" if world_size > 1 else "cuda:0")
        torch.cuda.set_device(device)
    else:
        device = torch.device("cpu")

    trainer = ESRGANTrainer(config, device, rank, world_size)
    trainer.train(args.resume)

    if world_size > 1:
        dist.destroy_process_group()


def main():
    parser = argparse.ArgumentParser(description="VisionUpscale ESRGAN Advanced Training")
    parser.add_argument("--config", type=str, default="config.yaml")
    parser.add_argument("--resume", type=str, default=None)
    parser.add_argument("--cpu", action="store_true")
    parser.add_argument("--num_gpus", type=int, default=1)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    with open(args.config, "r") as f:
        config = yaml.safe_load(f)

    set_seed(args.seed)

    if args.num_gpus > 1 and not args.cpu:
        mp.spawn(main_worker, args=(args.num_gpus, config, args), nprocs=args.num_gpus, join=True)
    else:
        main_worker(0, 1, config, args)


if __name__ == "__main__":
    main()
