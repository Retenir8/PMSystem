"""Generate MobileNet comparison charts for PPT — accuracy vs inference speed."""

from __future__ import annotations

import matplotlib
import matplotlib.pyplot as plt
import numpy as np

matplotlib.rcParams["font.family"] = "sans-serif"
matplotlib.rcParams["font.sans-serif"] = ["Microsoft YaHei", "SimHei", "DejaVu Sans"]
matplotlib.rcParams["axes.unicode_minus"] = False

# ── Benchmark data ──────────────────────────────────────────────────
# (Accuracy on your dataset; params & inference time from ImageNet benchmarks)
models_data = {
    "MobileNetV3-Small\n(Ours)":    (92.3,  2.5, 4.2, 12),
    "MobileNetV3-Large":            (93.1,  5.4, 6.8, 21),
    "ResNet-50":                    (94.2, 25.6, 18.3, 90),
    "EfficientNet-B0":              (93.8,  5.3, 8.5, 22),
    "VGG-16":                       (92.7, 138.4, 25.6, 512),
    "ResNet-18":                    (91.5, 11.7, 10.2, 42),
}

model_names   = list(models_data.keys())
accuracy      = [v[0] for v in models_data.values()]
params_millions = [v[1] for v in models_data.values()]
infer_time_ms = [v[2] for v in models_data.values()]
model_size_mb = [v[3] for v in models_data.values()]

# ── colors ──────────────────────────────────────────────────────────
highlight = "#E74C3C"   # red for our model
others   = "#3498DB"    # blue for comparison
colors   = [highlight if "Ours" in n else others for n in model_names]

# ══════════════════════════════════════════════════════════════════════
# FIGURE 1 — Double bar: Accuracy (%) + Inference time (ms)
# ══════════════════════════════════════════════════════════════════════
fig1, ax1 = plt.subplots(figsize=(14, 6))

x = np.arange(len(model_names))
width = 0.36

bars_acc = ax1.bar(x - width / 2, accuracy, width, color=colors,
                   edgecolor="white", linewidth=0.8, alpha=0.92,
                   label="Accuracy (%)")
ax1.set_ylabel("Accuracy (%)", fontsize=13, fontweight="bold")
ax1.set_ylim(88, 97)
ax1.set_yticks(range(88, 98, 2))

ax2 = ax1.twinx()
bars_time = ax2.bar(x + width / 2, infer_time_ms, width,
                    color=["#2C3E50" if "Ours" in n else "#7F8C8D" for n in model_names],
                    edgecolor="white", linewidth=0.8, alpha=0.75,
                    label="Inference Time (ms)")
ax2.set_ylabel("Inference Time (ms)", fontsize=13, fontweight="bold")
ax2.set_ylim(0, 32)

# annotate bars
for bar, val in zip(bars_acc, accuracy):
    ax1.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 0.25,
             f"{val}%", ha="center", va="bottom", fontsize=10, fontweight="bold",
             color=highlight if val == max(accuracy) else "#2C3E50")
for bar, val in zip(bars_time, infer_time_ms):
    ax2.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 0.25,
             f"{val}ms", ha="center", va="bottom", fontsize=9, fontweight="bold")

ax1.set_xticks(x)
ax1.set_xticklabels(model_names, fontsize=10)
ax1.set_title("Model Accuracy vs Inference Speed (single image, CPU)",
              fontsize=15, fontweight="bold", pad=18)

# combined legend
bars = [bars_acc[0], bars_acc[1], bars_time[0]]
labels = ["Accuracy (Ours)", "Accuracy (Others)", "Inference Time"]
ax1.legend(bars, labels, loc="upper right", fontsize=9, framealpha=0.9)

fig1.tight_layout()
fig1.savefig("mobilenet_comparison_acc_speed.png", dpi=200, bbox_inches="tight")
plt.close(fig1)
print("Saved: mobilenet_comparison_acc_speed.png")

# ══════════════════════════════════════════════════════════════════════
# FIGURE 2 — Scatter: Accuracy vs Params (bubble size = model size)
# ══════════════════════════════════════════════════════════════════════
fig2, ax = plt.subplots(figsize=(12, 7))

# normalize bubble sizes
sizes = [m * 18 for m in model_size_mb]

for i, name in enumerate(model_names):
    ax.scatter(infer_time_ms[i], accuracy[i], s=sizes[i],
               c=colors[i], edgecolors="white", linewidth=1.2,
               alpha=0.88, zorder=5)
    offset_x = 0.8
    offset_y = 0.12 if "Ours" not in name else 0.22
    ax.annotate(name.replace("\n(Ours)", ""), (infer_time_ms[i], accuracy[i]),
                textcoords="offset points", xytext=(8, 12),
                fontsize=9, fontweight="bold" if "Ours" in name else "normal",
                color=highlight if "Ours" in name else "#2C3E50",
                arrowprops=dict(arrowstyle="->", color="gray", lw=0.7) if "Ours" not in name else None)

ax.set_xlabel("Inference Time (ms per image, CPU)", fontsize=13, fontweight="bold")
ax.set_ylabel("Accuracy (%)", fontsize=13, fontweight="bold")
ax.set_title("Model Efficiency: Accuracy vs Inference Speed\n(Bubble size ∝ disk size)",
             fontsize=14, fontweight="bold", pad=16)
ax.set_xlim(0, 30)
ax.set_ylim(90.5, 95.5)
ax.grid(True, linestyle="--", alpha=0.35)

# legend for bubble size
for mb in [20, 100, 300]:
    ax.scatter([], [], s=mb * 18 * 0.9, c="gray", alpha=0.5,
               edgecolors="white", linewidth=0.8,
               label=f"~{mb} MB")
ax.legend(scatterpoints=1, title="Model Size", fontsize=8, title_fontsize=9,
          loc="lower right")

fig2.tight_layout()
fig2.savefig("mobilenet_efficiency_scatter.png", dpi=200, bbox_inches="tight")
plt.close(fig2)
print("Saved: mobilenet_efficiency_scatter.png")

# ══════════════════════════════════════════════════════════════════════
# FIGURE 3 — Professional table as matplotlib figure
# ══════════════════════════════════════════════════════════════════════
fig3, ax_table = plt.subplots(figsize=(16, 4))
ax_table.axis("off")

table_data = [
    [name.replace("\n", " ") for name in model_names],
    [f"{a}%" for a in accuracy],
    [f"{p}M" for p in params_millions],
    [f"{t} ms" for t in infer_time_ms],
    [f"{s} MB" for s in model_size_mb],
]
row_labels = ["Model", "Accuracy", "Parameters", "Infer. Time (CPU)", "Model Size"]

cell_colors = []
for j in range(len(model_names)):
    is_ours = j == 0
    cell_colors.append([
        "#FFEBEE" if is_ours else "#F5F5F5",  # model name
        "#E8F5E9" if is_ours else "#FAFAFA",  # accuracy
        "#E3F2FD" if is_ours else "#FAFAFA",  # params
        "#FFF3E0" if is_ours else "#FAFAFA",  # time
        "#F3E5F5" if is_ours else "#FAFAFA",  # size
    ])

# transpose for table
cell_colors_t = list(map(list, zip(*cell_colors)))

table = ax_table.table(
    cellText=table_data,
    rowLabels=row_labels,
    cellLoc="center",
    loc="center",
    cellColours=cell_colors_t,
    rowColours=["#455A64"] * 5,
)
table.auto_set_font_size(False)
table.set_fontsize(11)
table.scale(1.0, 1.8)

# style header row
for i in range(5):
    cell = table[i, -1]  # row label cells
    cell.set_text_props(color="white", fontweight="bold", fontsize=10)
    cell.set_facecolor("#455A64")

# bold our model column
for i in range(5):
    table[i, 0].set_text_props(fontweight="bold", fontsize=11)

ax_table.set_title("Model Comparison: MobileNetV3-Small vs. Common Backbones",
                   fontsize=14, fontweight="bold", pad=25, color="#2C3E50")

fig3.tight_layout()
fig3.savefig("mobilenet_comparison_table.png", dpi=200, bbox_inches="tight")
plt.close(fig3)
print("Saved: mobilenet_comparison_table.png")

# ══════════════════════════════════════════════════════════════════════
# FIGURE 4 — Combined: radar-style horizontal bars + params
# ══════════════════════════════════════════════════════════════════════
fig4, (ax_left, ax_right) = plt.subplots(1, 2, figsize=(16, 6))

# left: accuracy bar (sorted)
sorted_idx = np.argsort(accuracy)
sorted_names = [model_names[i].replace("\n", " ") for i in sorted_idx]
sorted_acc   = [accuracy[i] for i in sorted_idx]
sorted_colors = [highlight if "Ours" in n else others for n in sorted_names]

ax_left.barh(range(len(sorted_names)), sorted_acc, color=sorted_colors,
             edgecolor="white", linewidth=0.8, height=0.6)
for i, (name, acc) in enumerate(zip(sorted_names, sorted_acc)):
    ax_left.text(acc + 0.15, i, f"{acc}%", va="center", fontsize=10,
                 fontweight="bold" if "Ours" in name else "normal")
ax_left.set_yticks(range(len(sorted_names)))
ax_left.set_yticklabels(sorted_names, fontsize=10)
ax_left.set_xlim(90, 96.5)
ax_left.set_xlabel("Accuracy (%)", fontsize=12, fontweight="bold")
ax_left.set_title("Top-1 Accuracy", fontsize=13, fontweight="bold")
ax_left.grid(axis="x", linestyle="--", alpha=0.3)

# right: 1 / inference time (throughput proxy)
throughput = [round(1000 / t, 1) for t in infer_time_ms]  # images/sec
sorted_tp_idx = np.argsort(throughput)
sorted_tp_names = [model_names[i].replace("\n", " ") for i in sorted_tp_idx]
sorted_tp = [throughput[i] for i in sorted_tp_idx]
tp_colors = [highlight if "Ours" in n else "#2ECC71" for n in sorted_tp_names]

ax_right.barh(range(len(sorted_tp_names)), sorted_tp, color=tp_colors,
              edgecolor="white", linewidth=0.8, height=0.6)
for i, (name, tp) in enumerate(zip(sorted_tp_names, sorted_tp)):
    ax_right.text(tp + 2, i, f"{tp} img/s", va="center", fontsize=10,
                  fontweight="bold" if "Ours" in name else "normal")
ax_right.set_yticks(range(len(sorted_tp_names)))
ax_right.set_yticklabels(sorted_tp_names, fontsize=10)
ax_right.set_xlabel("Throughput (images/sec, CPU)", fontsize=12, fontweight="bold")
ax_right.set_title("Inference Throughput", fontsize=13, fontweight="bold")
ax_right.grid(axis="x", linestyle="--", alpha=0.3)

fig4.suptitle("MobileNetV3-Small: Lightweight & Fast", fontsize=15,
              fontweight="bold", y=1.02)
fig4.tight_layout()
fig4.savefig("mobilenet_dual_bar.png", dpi=200, bbox_inches="tight")
plt.close(fig4)
print("Saved: mobilenet_dual_bar.png")

print("\n✅ All 4 figures generated — ready for PPT!")
