"""
电力输电线路隐患分类 - 轻量化模型对比训练
模型: MobileNetV3-Small, MobileNetV2, EfficientNet-Lite0, ResNet18
"""
import os
import sys
import json
import time
import copy
from pathlib import Path
from collections import Counter

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler
from torch.optim.lr_scheduler import CosineAnnealingLR, ReduceLROnPlateau
from torch.cuda.amp import GradScaler, autocast

import torchvision.transforms as T
from torchvision.models import (
    mobilenet_v3_small, mobilenet_v2, efficientnet_b0, resnet18,
    MobileNet_V3_Small_Weights, MobileNet_V2_Weights,
    EfficientNet_B0_Weights, ResNet18_Weights
)

from PIL import Image
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

# ── 配置 ──────────────────────────────────────────────────
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")
DATASET_ROOT = Path("../dataset")
OUTPUT_DIR = Path("./outputs")
OUTPUT_DIR.mkdir(exist_ok=True)

BATCH_SIZE = 32
NUM_EPOCHS = 80
LR = 1e-3
WEIGHT_DECAY = 1e-4
NUM_WORKERS = 4
IMG_SIZE = 224
USE_AMP = True  # 混合精度
PATIENCE = 15   # 早停

CLASS_NAMES = ["channel_risk", "fire", "ice_covered", "normal"]


# ── 数据集 ─────────────────────────────────────────────────
class PowerLineDataset(Dataset):
    """支持嵌套目录结构 (JPEGImages子目录 / 直接存放)"""

    def __init__(self, root, split="train", transform=None):
        self.root = Path(root)
        self.transform = transform
        self.samples = []
        self.labels = []

        for label_idx, cls_name in enumerate(CLASS_NAMES):
            cls_dir = self.root / cls_name
            jpeg_dir = cls_dir / "JPEGImages"
            if jpeg_dir.exists():
                img_dir = jpeg_dir
            else:
                img_dir = cls_dir

            if not img_dir.exists():
                continue

            imgs = sorted([p for p in img_dir.iterdir()
                           if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".bmp")])

            # 按8:1:1分层划分
            np.random.seed(42)
            n = len(imgs)
            indices = np.random.permutation(n)
            train_end = int(n * 0.8)
            val_end = int(n * 0.9)

            if split == "train":
                selected = indices[:train_end]
            elif split == "val":
                selected = indices[train_end:val_end]
            else:
                selected = indices[val_end:]

            for idx in selected:
                self.samples.append(str(imgs[idx]))
                self.labels.append(label_idx)

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        img = Image.open(self.samples[idx]).convert("RGB")
        label = self.labels[idx]
        if self.transform:
            img = self.transform(img)
        return img, label


def get_transforms(train=True):
    if train:
        return T.Compose([
            T.Resize((IMG_SIZE, IMG_SIZE)),
            T.RandomHorizontalFlip(p=0.5),
            T.RandomVerticalFlip(p=0.3),
            T.RandomRotation(15),
            T.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.2, hue=0.1),
            T.RandomAffine(degrees=0, translate=(0.1, 0.1)),
            T.ToTensor(),
            T.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ])
    else:
        return T.Compose([
            T.Resize((IMG_SIZE, IMG_SIZE)),
            T.ToTensor(),
            T.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ])


# ── 模型定义 ───────────────────────────────────────────────
def build_model(name):
    if name == "MobileNetV3-Small":
        model = mobilenet_v3_small(weights=MobileNet_V3_Small_Weights.IMAGENET1K_V1)
    elif name == "MobileNetV2":
        model = mobilenet_v2(weights=MobileNet_V2_Weights.IMAGENET1K_V1)
    elif name == "EfficientNet-Lite0":
        model = efficientnet_b0(weights=EfficientNet_B0_Weights.IMAGENET1K_V1)
    elif name == "ResNet18":
        model = resnet18(weights=ResNet18_Weights.IMAGENET1K_V1)
    else:
        raise ValueError(f"Unknown model: {name}")

    # 替换分类头
    if hasattr(model, "classifier"):
        if isinstance(model.classifier, nn.Sequential):
            in_features = model.classifier[-1].in_features
            model.classifier[-1] = nn.Linear(in_features, len(CLASS_NAMES))
        else:
            in_features = model.classifier.in_features
            model.classifier = nn.Linear(in_features, len(CLASS_NAMES))
    elif hasattr(model, "fc"):
        in_features = model.fc.in_features
        model.fc = nn.Linear(in_features, len(CLASS_NAMES))
    elif hasattr(model, "head"):
        if isinstance(model.head, nn.Sequential):
            in_features = model.head[-1].in_features
            model.head[-1] = nn.Linear(in_features, len(CLASS_NAMES))
        else:
            in_features = model.head.in_features
            model.head = nn.Linear(in_features, len(CLASS_NAMES))

    return model.to(DEVICE)


# ── 训练引擎 ───────────────────────────────────────────────
class MetricRecorder:
    """记录并持久化所有训练指标"""

    def __init__(self, model_name):
        self.model_name = model_name
        self.train_loss = []
        self.train_acc = []
        self.val_loss = []
        self.val_acc = []
        self.epoch_times = []
        self.lr_history = []
        self.best_epoch = 0
        self.best_val_acc = 0.0
        self.total_train_time = 0.0

    def record_epoch(self, train_loss, train_acc, val_loss, val_acc, epoch_time, lr):
        self.train_loss.append(train_loss)
        self.train_acc.append(train_acc)
        self.val_loss.append(val_loss)
        self.val_acc.append(val_acc)
        self.epoch_times.append(epoch_time)
        self.lr_history.append(lr)

    def to_dict(self):
        return {
            "model": self.model_name,
            "train_loss": self.train_loss,
            "train_acc": self.train_acc,
            "val_loss": self.val_loss,
            "val_acc": self.val_acc,
            "epoch_times": self.epoch_times,
            "lr_history": self.lr_history,
            "best_epoch": self.best_epoch,
            "best_val_acc": self.best_val_acc,
            "total_train_time": self.total_train_time,
        }

    def save(self, path):
        with open(path, "w") as f:
            json.dump(self.to_dict(), f, indent=2, ensure_ascii=False)


def train_epoch(model, loader, criterion, optimizer, scaler):
    model.train()
    total_loss, correct, total = 0.0, 0, 0

    for imgs, labels in loader:
        imgs, labels = imgs.to(DEVICE), labels.to(DEVICE)

        optimizer.zero_grad()
        with autocast(enabled=USE_AMP):
            outputs = model(imgs)
            loss = criterion(outputs, labels)

        scaler.scale(loss).backward()
        scaler.step(optimizer)
        scaler.update()

        total_loss += loss.item() * imgs.size(0)
        correct += (outputs.argmax(1) == labels).sum().item()
        total += imgs.size(0)

    return total_loss / max(total, 1), correct / max(total, 1)


@torch.no_grad()
def validate(model, loader, criterion):
    model.eval()
    total_loss, correct, total = 0.0, 0, 0
    all_preds, all_labels = [], []

    for imgs, labels in loader:
        imgs, labels = imgs.to(DEVICE), labels.to(DEVICE)
        outputs = model(imgs)
        loss = criterion(outputs, labels)

        total_loss += loss.item() * imgs.size(0)
        preds = outputs.argmax(1)
        correct += (preds == labels).sum().item()
        total += imgs.size(0)
        all_preds.extend(preds.cpu().tolist())
        all_labels.extend(labels.cpu().tolist())

    return total_loss / max(total, 1), correct / max(total, 1)


def train_model(model_name, train_loader, val_loader):
    print(f"\n{'='*60}")
    print(f"  开始训练: {model_name}")
    print(f"{'='*60}")

    model = build_model(model_name)
    recorder = MetricRecorder(model_name)

    # 类别权重 (处理不均衡)
    all_labels = [train_loader.dataset.labels[i] for i in range(len(train_loader.dataset))]
    class_counts = Counter(all_labels)
    weights = [1.0 / max(class_counts.get(i, 1), 1) for i in range(len(CLASS_NAMES))]
    weights = torch.tensor(weights, dtype=torch.float).to(DEVICE)

    criterion = nn.CrossEntropyLoss(weight=weights)
    optimizer = optim.AdamW(model.parameters(), lr=LR, weight_decay=WEIGHT_DECAY)
    scheduler = CosineAnnealingLR(optimizer, T_max=NUM_EPOCHS, eta_min=1e-6)
    scaler = GradScaler(enabled=USE_AMP)

    best_acc = 0.0
    best_weights = None
    patience_counter = 0
    train_start = time.time()

    for epoch in range(NUM_EPOCHS):
        epoch_start = time.time()

        train_loss, train_acc = train_epoch(model, train_loader, criterion, optimizer, scaler)
        val_loss, val_acc = validate(model, val_loader, criterion)
        current_lr = optimizer.param_groups[0]["lr"]
        scheduler.step()

        epoch_time = time.time() - epoch_start
        recorder.record_epoch(train_loss, train_acc, val_loss, val_acc, epoch_time, current_lr)

        if val_acc > best_acc:
            best_acc = val_acc
            best_weights = copy.deepcopy(model.state_dict())
            recorder.best_epoch = epoch + 1
            recorder.best_val_acc = best_acc
            patience_counter = 0
        else:
            patience_counter += 1

        if (epoch + 1) % 5 == 0 or epoch == 0:
            print(f"Epoch {epoch+1:3d}/{NUM_EPOCHS} | "
                  f"Train Loss: {train_loss:.4f} | Train Acc: {train_acc:.4f} | "
                  f"Val Loss: {val_loss:.4f} | Val Acc: {val_acc:.4f} | "
                  f"Time: {epoch_time:.2f}s | LR: {current_lr:.2e}")

        if patience_counter >= PATIENCE:
            print(f"  → 早停于 Epoch {epoch+1}, 最佳 Val Acc: {best_acc:.4f}")
            break

    recorder.total_train_time = time.time() - train_start

    # 恢复最佳权重并保存
    model.load_state_dict(best_weights)
    torch.save(best_weights, OUTPUT_DIR / f"{model_name}_best.pth")
    recorder.save(OUTPUT_DIR / f"{model_name}_metrics.json")

    return recorder


# ── 测试评估 ───────────────────────────────────────────────
@torch.no_grad()
def evaluate(model_name, test_loader):
    model = build_model(model_name)
    state = torch.load(OUTPUT_DIR / f"{model_name}_best.pth", weights_only=True)
    model.load_state_dict(state)
    model.eval()

    correct, total = 0, 0
    class_correct = [0] * len(CLASS_NAMES)
    class_total = [0] * len(CLASS_NAMES)

    for imgs, labels in test_loader:
        imgs, labels = imgs.to(DEVICE), labels.to(DEVICE)
        outputs = model(imgs)
        preds = outputs.argmax(1)

        correct += (preds == labels).sum().item()
        total += imgs.size(0)
        for i in range(len(labels)):
            lbl = labels[i].item()
            class_total[lbl] += 1
            if preds[i] == lbl:
                class_correct[lbl] += 1

    acc = correct / max(total, 1)
    per_class = {CLASS_NAMES[i]: class_correct[i] / max(class_total[i], 1)
                 for i in range(len(CLASS_NAMES))}

    result = {"model": model_name, "test_acc": acc, "per_class_acc": per_class}
    print(f"\n  {model_name} Test Accuracy: {acc:.4f}")
    for cls_name, cls_acc in per_class.items():
        print(f"    {cls_name}: {cls_acc:.4f}")

    return result


# ── 可视化 ─────────────────────────────────────────────────
def plot_single_model(recorder):
    """单模型训练曲线"""
    name = recorder.model_name
    epochs = range(1, len(recorder.train_loss) + 1)

    fig, axes = plt.subplots(1, 3, figsize=(18, 5))

    # Loss
    axes[0].plot(epochs, recorder.train_loss, "b-", label="Train Loss", linewidth=1.5)
    axes[0].plot(epochs, recorder.val_loss, "r-", label="Val Loss", linewidth=1.5)
    axes[0].set_xlabel("Epoch"); axes[0].set_ylabel("Loss")
    axes[0].set_title(f"{name} - Loss"); axes[0].legend(); axes[0].grid(True, alpha=0.3)

    # Accuracy
    axes[1].plot(epochs, recorder.train_acc, "b-", label="Train Acc", linewidth=1.5)
    axes[1].plot(epochs, recorder.val_acc, "r-", label="Val Acc", linewidth=1.5)
    axes[1].axhline(y=recorder.best_val_acc, color="g", linestyle="--", alpha=0.5, label=f"Best={recorder.best_val_acc:.4f}")
    axes[1].set_xlabel("Epoch"); axes[1].set_ylabel("Accuracy")
    axes[1].set_title(f"{name} - Accuracy"); axes[1].legend(); axes[1].grid(True, alpha=0.3)

    # Time per epoch
    axes[2].bar(epochs, recorder.epoch_times, color="steelblue", alpha=0.7)
    axes[2].axhline(y=np.mean(recorder.epoch_times), color="r", linestyle="--", label=f"Mean={np.mean(recorder.epoch_times):.2f}s")
    axes[2].set_xlabel("Epoch"); axes[2].set_ylabel("Time (s)")
    axes[2].set_title(f"{name} - Epoch Time"); axes[2].legend(); axes[2].grid(True, alpha=0.3)

    plt.tight_layout()
    fig.savefig(OUTPUT_DIR / f"{name}_curves.png", dpi=150, bbox_inches="tight")
    plt.close()
    print(f"  ✓ 已保存 {name}_curves.png")


def plot_comparison(recorders, test_results):
    """四模型对比图"""
    names = [r.model_name for r in recorders]

    fig, axes = plt.subplots(2, 3, figsize=(20, 12))

    # Loss 对比
    for r in recorders:
        epochs = range(1, len(r.train_loss) + 1)
        axes[0, 0].plot(epochs, r.val_loss, linewidth=1.5, alpha=0.85, label=r.model_name)
    axes[0, 0].set_xlabel("Epoch"); axes[0, 0].set_ylabel("Val Loss")
    axes[0, 0].set_title("Validation Loss Comparison"); axes[0, 0].legend(); axes[0, 0].grid(True, alpha=0.3)

    # Accuracy 对比
    for r in recorders:
        epochs = range(1, len(r.val_acc) + 1)
        axes[0, 1].plot(epochs, r.val_acc, linewidth=1.5, alpha=0.85, label=r.model_name)
    axes[0, 1].set_xlabel("Epoch"); axes[0, 1].set_ylabel("Val Accuracy")
    axes[0, 1].set_title("Validation Accuracy Comparison"); axes[0, 1].legend(); axes[0, 1].grid(True, alpha=0.3)

    # 每类准确率热力图（所有模型汇总对比）
    all_per_class = {}
    for t in test_results:
        all_per_class[t["model"]] = t["per_class_acc"]

    cls_names = CLASS_NAMES
    heat_data = []
    for name in names:
        heat_data.append([all_per_class[name][c] for c in cls_names])

    im = axes[0, 2].imshow(heat_data, cmap="YlOrRd", vmin=0, vmax=1, aspect="auto")
    axes[0, 2].set_xticks(range(len(cls_names))); axes[0, 2].set_xticklabels(cls_names, rotation=20, ha="right", fontsize=9)
    axes[0, 2].set_yticks(range(len(names))); axes[0, 2].set_yticklabels(names, fontsize=9)
    axes[0, 2].set_title("Per-Class Accuracy Heatmap")
    for i in range(len(names)):
        for j in range(len(cls_names)):
            axes[0, 2].text(j, i, f"{heat_data[i][j]:.3f}", ha="center", va="center", fontsize=8)
    plt.colorbar(im, ax=axes[0, 2])

    # 总训练时间
    times = [r.total_train_time for r in recorders]
    bars = axes[1, 0].bar(names, times, color=["#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4"])
    axes[1, 0].set_ylabel("Time (s)"); axes[1, 0].set_title("Total Training Time")
    for bar, t in zip(bars, times):
        axes[1, 0].text(bar.get_x() + bar.get_width()/2, bar.get_height() + 5, f"{t:.1f}s", ha="center", fontsize=10)
    axes[1, 0].tick_params(axis="x", rotation=15)

    # 平均每epoch时间
    avg_times = [np.mean(r.epoch_times) for r in recorders]
    bars = axes[1, 1].bar(names, avg_times, color=["#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4"])
    axes[1, 1].set_ylabel("Time (s)"); axes[1, 1].set_title("Average Epoch Time")
    for bar, t in zip(bars, avg_times):
        axes[1, 1].text(bar.get_x() + bar.get_width()/2, bar.get_height() + 0.1, f"{t:.2f}s", ha="center", fontsize=10)
    axes[1, 1].tick_params(axis="x", rotation=15)

    # Test Accuracy 对比
    test_accs = [t["test_acc"] for t in test_results]
    bars = axes[1, 2].bar(names, test_accs, color=["#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4"])
    axes[1, 2].set_ylabel("Accuracy"); axes[1, 2].set_title("Test Accuracy Comparison")
    axes[1, 2].set_ylim(0, 1.05)
    for bar, a in zip(bars, test_accs):
        axes[1, 2].text(bar.get_x() + bar.get_width()/2, bar.get_height() + 0.01, f"{a:.4f}", ha="center", fontsize=10)
    axes[1, 2].tick_params(axis="x", rotation=15)

    plt.tight_layout()
    fig.savefig(OUTPUT_DIR / "comparison_summary.png", dpi=150, bbox_inches="tight")
    plt.close()
    print("  ✓ 已保存 comparison_summary.png")


def plot_model_params():
    """模型参数量和大小对比"""
    names = ["MobileNetV3-Small", "MobileNetV2", "EfficientNet-Lite0", "ResNet18"]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 5))

    params = []
    sizes = []
    for name in names:
        model = build_model(name)
        n_params = sum(p.numel() for p in model.parameters())
        params.append(n_params / 1e6)
        torch.save(model.state_dict(), OUTPUT_DIR / f"_tmp_{name}.pth")
        size_mb = os.path.getsize(OUTPUT_DIR / f"_tmp_{name}.pth") / 1e6
        sizes.append(size_mb)
        os.remove(OUTPUT_DIR / f"_tmp_{name}.pth")

    colors = ["#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4"]
    ax1.bar(names, params, color=colors)
    ax1.set_ylabel("Parameters (M)"); ax1.set_title("Model Parameters")
    for bar, p in zip(ax1.patches, params):
        ax1.text(bar.get_x() + bar.get_width()/2, bar.get_height() + 0.05, f"{p:.2f}M", ha="center", fontsize=10)
    ax1.tick_params(axis="x", rotation=15)

    ax2.bar(names, sizes, color=colors)
    ax2.set_ylabel("Size (MB)"); ax2.set_title("Model File Size")
    for bar, s in zip(ax2.patches, sizes):
        ax2.text(bar.get_x() + bar.get_width()/2, bar.get_height() + 0.02, f"{s:.2f}MB", ha="center", fontsize=10)
    ax2.tick_params(axis="x", rotation=15)

    plt.tight_layout()
    fig.savefig(OUTPUT_DIR / "model_params.png", dpi=150, bbox_inches="tight")
    plt.close()
    print("  ✓ 已保存 model_params.png")


# ── 主流程 ─────────────────────────────────────────────────
def main():
    print(f"Device: {DEVICE}")
    print(f"Dataset: {DATASET_ROOT.resolve()}")
    print(f"Classes: {CLASS_NAMES}")

    # 数据加载
    train_set = PowerLineDataset(DATASET_ROOT, "train", get_transforms(True))
    val_set = PowerLineDataset(DATASET_ROOT, "val", get_transforms(False))
    test_set = PowerLineDataset(DATASET_ROOT, "test", get_transforms(False))

    print(f"\nTrain: {len(train_set)}, Val: {len(val_set)}, Test: {len(test_set)}")

    # 加权采样 (缓解不均衡)
    train_labels = [train_set.labels[i] for i in range(len(train_set))]
    class_counts = Counter(train_labels)
    sample_weights = [1.0 / class_counts[lbl] for lbl in train_labels]
    sampler = WeightedRandomSampler(sample_weights, len(sample_weights), replacement=True)

    train_loader = DataLoader(train_set, batch_size=BATCH_SIZE, sampler=sampler, num_workers=NUM_WORKERS, pin_memory=True)
    val_loader = DataLoader(val_set, batch_size=BATCH_SIZE, shuffle=False, num_workers=NUM_WORKERS, pin_memory=True)
    test_loader = DataLoader(test_set, batch_size=BATCH_SIZE, shuffle=False, num_workers=NUM_WORKERS, pin_memory=True)

    # 四个模型
    model_names = ["MobileNetV3-Small", "MobileNetV2", "EfficientNet-Lite0", "ResNet18"]
    recorders = []
    test_results = []

    for name in model_names:
        rec = train_model(name, train_loader, val_loader)
        recorders.append(rec)
        plot_single_model(rec)

        test_res = evaluate(name, test_loader)
        test_results.append(test_res)

    # 对比图
    plot_comparison(recorders, test_results)
    plot_model_params()

    # 保存汇总
    summary = {
        "config": {
            "batch_size": BATCH_SIZE, "epochs": NUM_EPOCHS, "lr": LR,
            "image_size": IMG_SIZE, "weight_decay": WEIGHT_DECAY,
            "patience": PATIENCE, "device": str(DEVICE),
        },
        "dataset": {
            "train": len(train_set), "val": len(val_set), "test": len(test_set),
            "classes": CLASS_NAMES,
        },
        "results": [r.to_dict() for r in recorders],
        "test_results": test_results,
    }
    with open(OUTPUT_DIR / "summary.json", "w") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)

    print(f"\n{'='*60}")
    print("  训练完成! 所有结果已保存至:", OUTPUT_DIR.resolve())
    print(f"{'='*60}")

    print("\n  测试结果汇总:")
    print(f"  {'Model':<25} {'Test Acc':<12} {'Best Val Acc':<14} {'Total Time':<12}")
    print(f"  {'-'*62}")
    for r, t in zip(recorders, test_results):
        print(f"  {r.model_name:<25} {t['test_acc']:<12.4f} {r.best_val_acc:<14.4f} {r.total_train_time:<12.1f}s")


if __name__ == "__main__":
    main()
