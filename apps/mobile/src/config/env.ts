const envValue = (value: string | undefined, fallback: string) => {
  if (!value || value.trim().length === 0) {
    return fallback;
  }

  return value;
};

const parseBoolean = (value: string | undefined, fallback: boolean) => {
  if (value === undefined) {
    return fallback;
  }

  return value === "true";
};

const defaultApiBaseUrl = "http://172.20.10.4:8000/api";

const defaultWsBaseUrl = () => {
  const match = defaultApiBaseUrl.match(/^(https?):\/\/([^/]+)/i);
  if (!match) {
    return "ws://127.0.0.1:8000/ws";
  }

  return `${match[1].toLowerCase() === "https" ? "wss" : "ws"}://${match[2]}/ws`;
};

export const appConfig = {
  API_BASE_URL: envValue(import.meta.env.VITE_API_BASE_URL, defaultApiBaseUrl),
  WS_URL: envValue(import.meta.env.VITE_WS_URL, defaultWsBaseUrl()),
  MOCK_ENABLED: parseBoolean(import.meta.env.VITE_MOCK_ENABLED, false),
  WORKER_EMPLOYEE_CODE: envValue(import.meta.env.VITE_WORKER_EMPLOYEE_CODE, "JN-WK-001"),
  WORKER_ID: envValue(import.meta.env.VITE_WORKER_ID, ""),
  UPLOAD_MODE: envValue(import.meta.env.VITE_UPLOAD_MODE, "live"),
  MAP_MODE: envValue(import.meta.env.VITE_MAP_MODE, "native"),
  EDGE_INFERENCE_ENABLED: parseBoolean(import.meta.env.VITE_EDGE_INFERENCE_ENABLED, true),
  MAP_AMAP_H5_KEY: envValue(import.meta.env.VITE_MAP_AMAP_H5_KEY, ""),
  MAP_AMAP_SECURITY_JS_CODE: envValue(import.meta.env.VITE_MAP_AMAP_SECURITY_JS_CODE, ""),
  MAP_AMAP_SERVICE_HOST: envValue(import.meta.env.VITE_MAP_AMAP_SERVICE_HOST, ""),
  MAP_AMAP_APPKEY_ANDROID: envValue(import.meta.env.VITE_MAP_AMAP_APPKEY_ANDROID, ""),
  MAP_AMAP_APPKEY_IOS: envValue(import.meta.env.VITE_MAP_AMAP_APPKEY_IOS, ""),
} as const;
