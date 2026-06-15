from __future__ import annotations

import argparse
import copy
import random
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import torch
from torch import nn
from torch.optim import AdamW
from torch.optim.lr_scheduler import ReduceLROnPlateau
from torch.utils.data import DataLoader, Dataset
from torchvision import models, transforms
from torchvision.datasets import ImageFolder
from torchvision.datasets.folder import default_loader
from torchvision.models import MobileNet_V3_Small_Weights
from PIL import Image


def resize_shorter_side_and_center_crop(image: Image.Image, size: int) -> Image.Image:
    """Resize an image so the shorter side becomes `size`, then center crop to `size x size`."""

    if size <= 0:
        raise ValueError("size must be a positive integer")

    width, height = image.size
    if width == 0 or height == 0:
        raise ValueError("image must have non-zero width and height")

    if width < height:
        new_width = size
        new_height = int(round(height * size / width))
    else:
        new_height = size
        new_width = int(round(width * size / height))

    resample = getattr(Image, "Resampling", Image).LANCZOS
    resized = image.resize((new_width, new_height), resample)

    left = max((new_width - size) // 2, 0)
    top = max((new_height - size) // 2, 0)
    right = left + size
    bottom = top + size

    return resized.crop((left, top, right, bottom))


class ImageDataset(Dataset):
    def __init__(self, samples: list[tuple[str, int]], transform=None):
        self.samples = samples
        self.transform = transform

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, index: int):
        image_path, label = self.samples[index]
        image = default_loader(image_path)
        if self.transform is not None:
            image = self.transform(image)
        return image, label


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


def build_transforms(image_size: int):
    weights = MobileNet_V3_Small_Weights.DEFAULT
    normalize = weights.transforms()

    train_transform = transforms.Compose(
        [
            transforms.Lambda(
                lambda image: resize_shorter_side_and_center_crop(image, image_size)
            ),
            transforms.RandomHorizontalFlip(),
            transforms.RandomRotation(10),
            transforms.ToTensor(),
            transforms.Normalize(mean=normalize.mean, std=normalize.std),
        ]
    )
    eval_transform = transforms.Compose(
        [
            transforms.Lambda(
                lambda image: resize_shorter_side_and_center_crop(image, image_size)
            ),
            transforms.ToTensor(),
            transforms.Normalize(mean=normalize.mean, std=normalize.std),
        ]
    )
    return train_transform, eval_transform


def split_samples(
    samples: list[tuple[str, int]], train_ratio: float, val_ratio: float, seed: int
):
    if train_ratio <= 0 or val_ratio <= 0 or train_ratio + val_ratio >= 1:
        raise ValueError(
            "train_ratio and val_ratio must be > 0 and train_ratio + val_ratio < 1"
        )

    rng = random.Random(seed)
    by_class: dict[int, list[tuple[str, int]]] = {}
    for sample in samples:
        by_class.setdefault(sample[1], []).append(sample)

    train_samples: list[tuple[str, int]] = []
    val_samples: list[tuple[str, int]] = []
    test_samples: list[tuple[str, int]] = []

    for class_samples in by_class.values():
        rng.shuffle(class_samples)
        total = len(class_samples)
        train_count = int(total * train_ratio)
        val_count = int(total * val_ratio)

        train_samples.extend(class_samples[:train_count])
        val_samples.extend(class_samples[train_count : train_count + val_count])
        test_samples.extend(class_samples[train_count + val_count :])

    rng.shuffle(train_samples)
    rng.shuffle(val_samples)
    rng.shuffle(test_samples)
    return train_samples, val_samples, test_samples


def build_datasets(
    data_dir: Path, train_ratio: float, val_ratio: float, seed: int, image_size: int
):
    if not data_dir.exists():
        raise FileNotFoundError(f"Dataset directory not found: {data_dir}")

    base_dataset = ImageFolder(root=str(data_dir))
    if not base_dataset.samples:
        raise FileNotFoundError(f"No images found under: {data_dir}")

    train_transform, eval_transform = build_transforms(image_size)
    train_samples, val_samples, test_samples = split_samples(
        base_dataset.samples, train_ratio, val_ratio, seed
    )

    train_dataset = ImageDataset(train_samples, transform=train_transform)
    val_dataset = ImageDataset(val_samples, transform=eval_transform)
    test_dataset = ImageDataset(test_samples, transform=eval_transform)
    return train_dataset, val_dataset, test_dataset, base_dataset.classes


def make_model(
    device: torch.device, num_classes: int, freeze_backbone: bool
) -> nn.Module:
    model = models.mobilenet_v3_small(weights=MobileNet_V3_Small_Weights.DEFAULT)

    if freeze_backbone:
        for param in model.parameters():
            param.requires_grad = False

    classifier = model.classifier
    in_features = classifier[3].in_features
    classifier[3] = nn.Linear(in_features, num_classes)
    model.classifier = classifier
    model.to(device)
    return model


def evaluate(
    model: nn.Module, loader: DataLoader, criterion: nn.Module, device: torch.device
):
    model.eval()
    total_loss = 0.0
    total_correct = 0
    total_samples = 0

    with torch.no_grad():
        for images, labels in loader:
            images = images.to(device)
            labels = labels.long().to(device)

            logits = model(images)
            loss = criterion(logits, labels)

            preds = torch.argmax(logits, dim=1)
            total_correct += (preds == labels).sum().item()
            total_loss += loss.item() * images.size(0)
            total_samples += images.size(0)

    avg_loss = total_loss / max(total_samples, 1)
    avg_acc = total_correct / max(total_samples, 1)
    return avg_loss, avg_acc


def train(args: argparse.Namespace) -> None:
    set_seed(args.seed)

    data_dir = Path(args.data_dir)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Using device: {device}")

    train_dataset, val_dataset, test_dataset, classes = build_datasets(
        data_dir=data_dir,
        train_ratio=args.train_ratio,
        val_ratio=args.val_ratio,
        seed=args.seed,
        image_size=args.image_size,
    )
    print(f"Classes: {classes}")
    print(
        f"Train/Val/Test sizes: {len(train_dataset)}/{len(val_dataset)}/{len(test_dataset)}"
    )

    train_loader = DataLoader(
        train_dataset,
        batch_size=args.batch_size,
        shuffle=True,
        num_workers=args.num_workers,
        pin_memory=device.type == "cuda",
    )
    val_loader = DataLoader(
        val_dataset,
        batch_size=args.batch_size,
        shuffle=False,
        num_workers=args.num_workers,
        pin_memory=device.type == "cuda",
    )
    test_loader = DataLoader(
        test_dataset,
        batch_size=args.batch_size,
        shuffle=False,
        num_workers=args.num_workers,
        pin_memory=device.type == "cuda",
    )

    num_classes = len(classes)
    if num_classes < 2:
        raise ValueError("At least two classes are required for classification")

    model = make_model(
        device=device, num_classes=num_classes, freeze_backbone=args.freeze_backbone
    )
    criterion = nn.CrossEntropyLoss()
    optimizer = AdamW(
        (param for param in model.parameters() if param.requires_grad),
        lr=args.lr,
        weight_decay=args.weight_decay,
    )
    scheduler = ReduceLROnPlateau(optimizer, mode="max", factor=0.5, patience=2)

    best_state = None
    best_val_acc = -1.0
    train_losses: list[float] = []
    train_accs: list[float] = []
    val_losses: list[float] = []
    val_accs: list[float] = []

    for epoch in range(1, args.epochs + 1):
        model.train()
        running_loss = 0.0
        running_correct = 0
        running_samples = 0

        for images, labels in train_loader:
            images = images.to(device)
            labels = labels.long().to(device)

            optimizer.zero_grad()
            logits = model(images)
            loss = criterion(logits, labels)
            loss.backward()
            optimizer.step()

            preds = torch.argmax(logits, dim=1)
            running_correct += (preds == labels).sum().item()
            running_loss += loss.item() * images.size(0)
            running_samples += images.size(0)

        train_loss = running_loss / max(running_samples, 1)
        train_acc = running_correct / max(running_samples, 1)
        val_loss, val_acc = evaluate(model, val_loader, criterion, device)
        scheduler.step(val_acc)
        train_losses.append(train_loss)
        train_accs.append(train_acc)
        val_losses.append(val_loss)
        val_accs.append(val_acc)

        print(
            f"Epoch [{epoch}/{args.epochs}] "
            f"Train Loss: {train_loss:.4f} | Train Acc: {train_acc:.4f} | "
            f"Val Loss: {val_loss:.4f} | Val Acc: {val_acc:.4f}"
        )

        if val_acc > best_val_acc:
            best_val_acc = val_acc
            best_state = copy.deepcopy(model.state_dict())

    if best_state is not None:
        model.load_state_dict(best_state)

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        model.state_dict(),
        output_path,
    )
    print(f"Saved best model to: {output_path}")

    test_loss, test_acc = evaluate(model, test_loader, criterion, device)
    print(f"Test Loss: {test_loss:.4f} | Test Acc: {test_acc:.4f}")

    epochs = range(1, len(train_losses) + 1)
    fig, axes = plt.subplots(1, 2, figsize=(12, 4))
    axes[0].plot(epochs, train_losses, label="Train Loss")
    axes[0].plot(epochs, val_losses, label="Val Loss")
    axes[0].set_title("Loss Curve")
    axes[0].set_xlabel("Epoch")
    axes[0].set_ylabel("Loss")
    axes[0].legend()

    axes[1].plot(epochs, train_accs, label="Train Acc")
    axes[1].plot(epochs, val_accs, label="Val Acc")
    axes[1].set_title("Accuracy Curve")
    axes[1].set_xlabel("Epoch")
    axes[1].set_ylabel("Accuracy")
    axes[1].legend()

    fig.tight_layout()
    curve_path = output_path.with_name(f"{output_path.stem}_curves.png")
    fig.savefig(curve_path, dpi=150)
    plt.close(fig)
    print(f"Saved training curves to: {curve_path}")


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Train MobileNetV3-Small for image classification"
    )
    parser.add_argument(
        "--data_dir",
        type=str,
        default=str(Path(__file__).resolve().parent / "dataset"),
        help="Dataset root directory with class subfolders",
    )
    parser.add_argument(
        "--epochs", type=int, default=20, help="Number of training epochs"
    )
    parser.add_argument("--batch_size", type=int, default=32, help="Batch size")
    parser.add_argument("--lr", type=float, default=1e-4, help="Learning rate")
    parser.add_argument("--weight_decay", type=float, default=1e-4, help="Weight decay")
    parser.add_argument(
        "--train_ratio", type=float, default=0.7, help="Train split ratio"
    )
    parser.add_argument(
        "--val_ratio", type=float, default=0.15, help="Validation split ratio"
    )
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    parser.add_argument(
        "--num_workers", type=int, default=0, help="Number of dataloader workers"
    )
    parser.add_argument(
        "--freeze_backbone", action="store_true", help="Freeze the MobileNetV3 backbone"
    )
    parser.add_argument("--image_size", type=int, default=224, help="Input image size")
    parser.add_argument(
        "--output",
        type=str,
        default="best_mobilenetv3_small.pth",
        help="Path to save best model",
    )
    return parser


def main() -> None:
    parser = build_arg_parser()
    args = parser.parse_args()
    train(args)


if __name__ == "__main__":
    main()
