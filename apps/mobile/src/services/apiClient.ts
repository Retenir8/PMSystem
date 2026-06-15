import { appConfig } from "@/config/env";

type QueryValue = string | number | boolean | null | undefined;

type QueryRecord = Record<string, QueryValue>;

interface ApiRequestOptions {
  path: string;
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: QueryRecord;
  data?: unknown;
  headers?: Record<string, string>;
  timeout?: number;
}

interface UploadFileItem {
  name: string;
  uri: string;
}

interface ApiUploadOptions {
  path: string;
  formData?: Record<string, string | number | boolean>;
  filePath?: string;
  fileFieldName?: string;
  files?: UploadFileItem[];
  timeout?: number;
}

const isAbsoluteUrl = (value: string) => /^https?:\/\//i.test(value);

const normalizeBaseUrl = (value: string) => value.replace(/\/+$/, "");

const buildQueryString = (query?: QueryRecord) => {
  if (!query) {
    return "";
  }

  const serialized = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join("&");

  return serialized ? `?${serialized}` : "";
};

const buildApiUrl = (path: string, query?: QueryRecord) => {
  if (isAbsoluteUrl(path)) {
    return `${path}${buildQueryString(query)}`;
  }

  const normalizedPath = path.replace(/^\/+/, "");
  return `${normalizeBaseUrl(appConfig.API_BASE_URL)}/${normalizedPath}${buildQueryString(query)}`;
};

const parseErrorMessage = (statusCode: number, data: unknown) => {
  if (typeof data === "string" && data.trim().length > 0) {
    return data;
  }

  if (data && typeof data === "object") {
    const payload = data as Record<string, unknown>;
    const detail = payload.detail;
    if (typeof detail === "string" && detail.trim().length > 0) {
      return detail;
    }

    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0];
      if (first && typeof first === "object" && "msg" in first && typeof first.msg === "string") {
        return first.msg;
      }
    }

    if (typeof payload.message === "string" && payload.message.trim().length > 0) {
      return payload.message;
    }
  }

  return `Request failed with status ${statusCode}`;
};

const parseJsonIfPossible = <T>(value: unknown): T => {
  if (typeof value !== "string") {
    return value as T;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return value as T;
  }
};

const request = <T>({
  path,
  method = "GET",
  query,
  data,
  headers,
  timeout = 12_000,
}: ApiRequestOptions) =>
  new Promise<T>((resolve, reject) => {
    uni.request({
      url: buildApiUrl(path, query),
      method: method as UniNamespace.RequestOptions["method"],
      data: data as UniNamespace.RequestOptions["data"],
      timeout,
      header: {
        ...(data && method !== "GET" ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      success: (response) => {
        const payload = response.data;
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(payload as T);
          return;
        }

        reject(new Error(parseErrorMessage(response.statusCode, payload)));
      },
      fail: (error) => {
        reject(new Error(typeof error?.errMsg === "string" ? error.errMsg : "Network request failed"));
      },
    });
  });

const upload = <T>({
  path,
  formData,
  filePath,
  fileFieldName = "file",
  files,
  timeout = 20_000,
}: ApiUploadOptions) =>
  new Promise<T>((resolve, reject) => {
    const normalizedFiles = files?.filter((item) => item.uri.trim().length > 0) ?? [];
    const hasMultiFiles = normalizedFiles.length > 1;
    const targetUrl = buildApiUrl(path);
    const uploadOptions = hasMultiFiles
      ? {
          url: targetUrl,
          files: normalizedFiles,
          timeout,
          formData,
        }
      : {
          url: targetUrl,
          name: fileFieldName,
          filePath: filePath ?? normalizedFiles[0]?.uri ?? "",
          timeout,
          formData,
        };

    uni.uploadFile({
      ...uploadOptions,
      success: (response) => {
        const payload = parseJsonIfPossible<unknown>(response.data);
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(payload as T);
          return;
        }

        reject(new Error(parseErrorMessage(response.statusCode, payload)));
      },
      fail: (error) => {
        reject(new Error(typeof error?.errMsg === "string" ? error.errMsg : "Upload failed"));
      },
    });
  });

const resolveAssetUrl = (value: string | null | undefined) => {
  if (!value) {
    return "";
  }

  if (isAbsoluteUrl(value) || value.startsWith("data:")) {
    return value;
  }

  const originMatch = normalizeBaseUrl(appConfig.API_BASE_URL).match(/^(https?:\/\/[^/]+)/i);
  const origin = originMatch?.[1] ?? normalizeBaseUrl(appConfig.API_BASE_URL);
  return `${origin}/${value.replace(/^\/+/, "")}`;
};

const buildSocketBaseUrl = () => appConfig.WS_URL.replace(/\/+$/, "");

export const apiClient = {
  request,
  upload,
  buildApiUrl,
  buildSocketBaseUrl,
  resolveAssetUrl,
};
