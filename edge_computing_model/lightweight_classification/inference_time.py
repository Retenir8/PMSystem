"""
电力输电线路隐患分类 - 推理时间测试
对每类一张图片，用四个已训练模型分别推理，统计分类时间。
"""
import os
import time
import json
from pathlib import Path

import torch
import torch.nn as nn
from torchvision import transforms as T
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

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")
DATASET_ROOT = Path("../dataset")
OUTPUT_DIR = Path("./outputs")
IMG_SIZE = 224
N_WARMUP = 50   # GPU warmup次数
N_RUNS = 100    # 正式测试次数

CLASS_NAMES = ["channel_risk", "fire", "ice_covered", "normal"]
MODEL_NAMES = ["MobileNetV3-Small", "MobileNetV2", "EfficientNet-Lite0", "ResNet18"]

transform = T.Compose([
    T.Resize((IMG_SIZE, IMG_SIZE)),
    T.ToTensor(),
    T.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
])


def find_one_image(cls_name):
    """每个类别找一张图片"""
    cls_dir = DATASET_ROOT / cls_name
    jpeg_dir = cls_dir / "JPEGImages"
    if jpeg_dir.exists():
        img_dir = jpeg_dir
    else:
        img_dir = cls_dir

    imgs = sorted([p for p in img_dir.iterdir()
                   if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".bmp")])
    return str(imgs[0]) if imgs else None


def build_model(name):
    if name == "MobileNetV3-Small":
        model = mobilenet_v3_small(weights=MobileNet_V3_Small_Weights.IMAGENET1K_V1)
    elif name == "MobileNetV2":
        model = mobilenet_v2(weights=MobileNet_V2_Weights.IMAGENET1K_V1)
    elif name == "EfficientNet-Lite0":
        model = efficientnet_b0(weights=EfficientNet_B0_Weights.IMAGENET1K_V1)
    elif name == "ResNet18":
        model = resnet18(weights=ResNet18_Weights.IMAGENET1K_V1)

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


@torch.no_grad()
def benchmark_inference(model, img_tensor):
    """测量单张图片推理时间 (ms)"""
    img_tensor = img_tensor.unsqueeze(0).to(DEVICE)  # add batch dim

    # Warmup
    for _ in range(N_WARMUP):
        _ = model(img_tensor)
    if DEVICE.type == "cuda":
        torch.cuda.synchronize()

    # 正式计时
    times = []
    for _ in range(N_RUNS):
        if DEVICE.type == "cuda":
            torch.cuda.synchronize()
        t0 = time.perf_counter()
        _ = model(img_tensor)
        if DEVICE.type == "cuda":
            torch.cuda.synchronize()
        t1 = time.perf_counter()
        times.append((t1 - t0) * 1000)  # ms

    return np.mean(times), np.std(times)


def main():
    print(f"Device: {DEVICE}")
    print(f"Warmup: {N_WARMUP}, Runs: {N_RUNS}\n")

    # 收集每类一张图
    images = {}
    for cls_name in CLASS_NAMES:
        path = find_one_image(cls_name)
        if path:
            images[cls_name] = path
            print(f"  {cls_name}: {Path(path).name}")
        else:
            print(f"  {cls_name}: 未找到图片!")
            return

    # 预加载图片tensor
    img_tensors = {}
    for cls_name, path in images.items():
        img = Image.open(path).convert("RGB")
        img_tensors[cls_name] = transform(img)

    # 测试每个模型对每类图片的推理时间
    all_results = {}

    for model_name in MODEL_NAMES:
        print(f"\n{'='*50}")
        print(f"  模型: {model_name}")
        print(f"{'='*50}")

        model = build_model(model_name)
        state = torch.load(OUTPUT_DIR / f"{model_name}_best.pth", weights_only=True)
        model.load_state_dict(state)
        model.eval()

        model_results = {}
        for cls_name in CLASS_NAMES:
            mean_ms, std_ms = benchmark_inference(model, img_tensors[cls_name])
            model_results[cls_name] = {"mean_ms": round(mean_ms, 4), "std_ms": round(std_ms, 4)}
            print(f"  {cls_name:20s} → {mean_ms:8.4f} ms (±{std_ms:.4f})")

        all_results[model_name] = model_results
        del model
        if DEVICE.type == "cuda":
            torch.cuda.empty_cache()

    # 持久化
    with open(OUTPUT_DIR / "inference_time.json", "w") as f:
        json.dump({
            "device": str(DEVICE),
            "warmup": N_WARMUP, "runs": N_RUNS,
            "results": all_results,
        }, f, indent=2, ensure_ascii=False)

    # ── 可视化 ──────────────────────────────────────────
    fig, axes = plt.subplots(1, 2, figsize=(16, 6))

    x = np.arange(len(CLASS_NAMES))
    width = 0.2
    colors = ["#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4"]

    # 柱状图：每张图片在每个模型上的推理时间
    for i, (model_name, results) in enumerate(all_results.items()):
        means = [results[c]["mean_ms"] for c in CLASS_NAMES]
        axes[0].bar(x + i * width, means, width, label=model_name, color=colors[i], alpha=0.85)

    axes[0].set_xlabel("Class"); axes[0].set_ylabel("Inference Time (ms)")
    axes[0].set_title("Per-Image Inference Time")
    axes[0].set_xticks(x + width * 1.5); axes[0].set_xticklabels(CLASS_NAMES, rotation=15, ha="right")
    axes[0].legend(fontsize=8); axes[0].grid(True, alpha=0.3, axis="y")

    # 平均推理时间对比
    avg_times = []
    std_times = []
    for model_name in MODEL_NAMES:
        all_means = [all_results[model_name][c]["mean_ms"] for c in CLASS_NAMES]
        avg_times.append(np.mean(all_means))
        std_times.append(np.std(all_means))

    bars = axes[1].bar(MODEL_NAMES, avg_times, color=colors, alpha=0.85)
    axes[1].errorbar(MODEL_NAMES, avg_times, yerr=std_times, fmt="none", ecolor="black", capsize=5)
    axes[1].set_ylabel("Avg Inference Time (ms)"); axes[1].set_title("Average Inference Time per Model")
    for bar, avg, std in zip(bars, avg_times, std_times):
        axes[1].text(bar.get_x() + bar.get_width()/2, bar.get_height() + 0.01,
                     f"{avg:.2f}ms\n±{std:.2f}", ha="center", fontsize=9)
    axes[1].tick_params(axis="x", rotation=15); axes[1].grid(True, alpha=0.3, axis="y")

    plt.tight_layout()
    fig.savefig(OUTPUT_DIR / "inference_time.png", dpi=150, bbox_inches="tight")
    plt.close()

    # 打印汇总表
    print(f"\n{'='*80}")
    print("  推理时间汇总 (ms)")
    print(f"{'='*80}")
    header = f"  {'Model':<25}" + "".join(f"{c:<18}" for c in CLASS_NAMES) + f"{'Avg':<12}"
    print(header)
    print(f"  {'-'*len(header)}")
    for model_name in MODEL_NAMES:
        vals = [f"{all_results[model_name][c]['mean_ms']:.4f}" for c in CLASS_NAMES]
        avg = np.mean([all_results[model_name][c]['mean_ms'] for c in CLASS_NAMES])
        print(f"  {model_name:<25}" + "".join(f"{v:<18}" for v in vals) + f"{avg:.4f}")

    print(f"\n  结果已保存至: {OUTPUT_DIR / 'inference_time.json'}")
    print(f"  图表已保存至: {OUTPUT_DIR / 'inference_time.png'}")


if __name__ == "__main__":
    main()
