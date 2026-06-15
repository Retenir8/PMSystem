import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const manifestPath = path.join(projectRoot, "src", "manifest.json");
const nodeProcess = globalThis.process;
const mode = nodeProcess.argv[2] ?? nodeProcess.env.NODE_ENV ?? "development";

const parseEnvFile = (filePath) => {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  const content = fs.readFileSync(filePath, "utf8");
  const result = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    result[key] = value;
  }

  return result;
};

const envFromFiles = [
  ".env",
  ".env.local",
  `.env.${mode}`,
  `.env.${mode}.local`,
].reduce((allEnv, fileName) => {
  return {
    ...allEnv,
    ...parseEnvFile(path.join(projectRoot, fileName)),
  };
}, {});

const env = {
  ...envFromFiles,
  ...Object.fromEntries(
    Object.entries(nodeProcess.env).filter(([, value]) => value !== undefined),
  ),
};

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

manifest["app-plus"] ??= {};
manifest["app-plus"].modules ??= {};
manifest["app-plus"].modules.Maps = {
  description: "地图",
};

manifest["app-plus"].distribute ??= {};
manifest["app-plus"].distribute.sdkConfigs ??= {};
manifest["app-plus"].distribute.sdkConfigs.maps = {
  amap: {
    appkey_android: env.VITE_MAP_AMAP_APPKEY_ANDROID ?? "",
    appkey_ios: env.VITE_MAP_AMAP_APPKEY_IOS ?? "",
  },
};

manifest.h5 ??= {};
manifest.h5.sdkConfigs ??= {};
manifest.h5.sdkConfigs.maps = {
  amap: {
    key: env.VITE_MAP_AMAP_H5_KEY ?? "",
    securityJsCode: env.VITE_MAP_AMAP_SECURITY_JS_CODE ?? "",
    serviceHost: env.VITE_MAP_AMAP_SERVICE_HOST ?? "",
  },
};

fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
