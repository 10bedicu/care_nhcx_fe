const CARE_ACCESS_TOKEN_LOCAL_STORAGE_KEY = "care_access_token";

function messageFromBody(data: unknown): string {
  if (typeof data === "string") {
    return data;
  }
  if (!data || typeof data !== "object") {
    return "";
  }

  const body = data as { detail?: unknown; errors?: { msg?: unknown }[] };
  if (typeof body.detail === "string" && body.detail) {
    return body.detail;
  }

  return (body.errors ?? [])
    .map((error) => (typeof error?.msg === "string" ? error.msg : ""))
    .filter(Boolean)
    .join(" ");
}

export class APIError extends Error {
  message: string;
  data: unknown;
  status: number;

  constructor(message: string, data: unknown, status: number) {
    super(message);
    this.name = "AbortError"; // this is required to skip error toasts by the core app, all the necessary errors are handled by the plug
    this.message = message;
    this.data = data;
    this.status = status;
  }
}

export async function request<Response>(
  path: string,
  options?: RequestInit
): Promise<Response> {
  const url = `${window.__CORE_ENV__?.apiUrl || ""}${path}`;

  const defaultHeaders = {
    Authorization: `Bearer ${localStorage.getItem(
      CARE_ACCESS_TOKEN_LOCAL_STORAGE_KEY
    )}`,
    "Content-Type": "application/json",
  };

  const requestInit = {
    ...(options ?? {}),
    headers: {
      ...defaultHeaders,
      ...(options?.headers ?? {}),
    },
  };

  const response = await fetch(url, requestInit);

  if (response.status === 204) {
    return {} as Response;
  }

  // TODO: parse response based on content type
  const data = await response.json();

  if (!response.ok) {
    if (response.status === 401) {
      // TODO: implement refresh token logic
    }

    throw new APIError(
      messageFromBody(data) || "Something went wrong",
      data,
      response.status
    );
  }

  return data as Response;
}

export const queryString = (
  params?: Record<string, string | number | boolean | undefined>
) => {
  if (!params) {
    return "";
  }

  const paramString = Object.keys(params)
    .filter((key) => params[key] !== undefined)
    .map((key) => `${key}=${params[key]}`)
    .join("&");

  return paramString ? `?${paramString}` : "";
};
