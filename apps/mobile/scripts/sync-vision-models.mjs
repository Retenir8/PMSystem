import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const sourceFiles = [
  "my_mobilenet_v3_small.onnx",
  "my_mobilenet_v3_small.onnx.data",
];

const pluginRoots = [
  path.join(projectRoot, "uni_modules", "pm-vision-inference"),
  path.join(projectRoot, "src", "uni_modules", "pm-vision-inference"),
];

for (const pluginRoot of pluginRoots) {
  const targetDir = path.join(pluginRoot, "utssdk", "app-android", "assets", "models");
  fs.mkdirSync(targetDir, { recursive: true });

  for (const fileName of sourceFiles) {
    const sourcePath = path.join(projectRoot, fileName);
    const targetPath = path.join(targetDir, fileName);

    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Missing vision model file: ${sourcePath}`);
    }

    fs.copyFileSync(sourcePath, targetPath);
  }
}
