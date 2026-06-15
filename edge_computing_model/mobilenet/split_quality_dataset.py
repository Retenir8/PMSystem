from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter


IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
QUALITY_NAMES = ["normal", "blurry", "dark", "overexposed"]


def collect_images(input_dir: Path) -> list[Path]:
    images = [path for path in input_dir.iterdir() if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS]
    images.sort()
    return images


def split_into_four(images: list[Path]) -> list[list[Path]]:
    total = len(images)
    if total % 4 != 0:
        raise ValueError(f"图片数量必须能被4整除，当前数量为 {total}")

    chunk_size = total // 4
    return [images[index * chunk_size : (index + 1) * chunk_size] for index in range(4)]


def make_normal(image: Image.Image) -> Image.Image:
    return image.copy()


def make_blurry(image: Image.Image) -> Image.Image:
    return image.filter(ImageFilter.GaussianBlur(radius=4))


def make_dark(image: Image.Image) -> Image.Image:
    return ImageEnhance.Brightness(image).enhance(0.45)


def make_overexposed(image: Image.Image) -> Image.Image:
    brighter = ImageEnhance.Brightness(image).enhance(1.65)
    return ImageEnhance.Contrast(brighter).enhance(1.12)


TRANSFORMS = {
    "normal": make_normal,
    "blurry": make_blurry,
    "dark": make_dark,
    "overexposed": make_overexposed,
}


def save_processed_images(source_images: list[Path], output_dir: Path, quality_name: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    transform = TRANSFORMS[quality_name]

    for image_path in source_images:
        with Image.open(image_path) as image:
            processed = transform(image)
            save_path = output_dir / image_path.name
            processed.save(save_path)


def main() -> None:
    parser = argparse.ArgumentParser(description="将 normal 数据集均分为 4 份并生成质量退化数据集")
    parser.add_argument(
        "--input-dir",
        type=Path,
        default=Path(__file__).resolve().parent / "dataset" / "normal",
        help="输入 normal 图片目录",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path(__file__).resolve().parent / "quality_dataset",
        help="输出 quality_dataset 目录",
    )
    args = parser.parse_args()

    images = collect_images(args.input_dir)
    if not images:
        raise FileNotFoundError(f"在 {args.input_dir} 中没有找到图片")

    chunks = split_into_four(images)

    for quality_name, chunk in zip(QUALITY_NAMES, chunks):
        save_processed_images(chunk, args.output_dir / quality_name, quality_name)

    print(f"已处理 {len(images)} 张图片，每类 {len(images) // 4} 张，输出到 {args.output_dir}")


if __name__ == "__main__":
    main()