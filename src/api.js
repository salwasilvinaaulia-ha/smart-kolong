export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  "http://localhost/smart-kolong/api/index.php";

let csrfToken = "";

export async function apiRequest(resource, options = {}) {
  const url = new URL(API_BASE_URL, window.location.href);
  url.searchParams.set("resource", resource);
  if (options.id) url.searchParams.set("id", options.id);
  for (const [key, value] of Object.entries(options.params || {})) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const method = options.method || "GET";
  const headers = {};
  if (options.body && !isFormData) headers["Content-Type"] = "application/json";
  if (method !== "GET" && csrfToken) headers["X-CSRF-Token"] = csrfToken;

  let response;
  try {
    response = await fetch(url, {
      method,
      credentials: "include",
      headers: Object.keys(headers).length ? headers : undefined,
      body: options.body
        ? isFormData
          ? options.body
          : JSON.stringify(options.body)
        : undefined,
    });
  } catch (error) {
    throw new Error(
      `Tidak dapat menjangkau API di ${API_BASE_URL}. Pastikan Apache aktif, folder API tersedia di document root, dan CORS mengizinkan frontend. Detail: ${error.message}`,
    );
  }
  const payload = await response.json().catch(() => ({}));
  if (typeof payload.csrf_token === "string") csrfToken = payload.csrf_token;
  if (!response.ok || payload.error) {
    const developmentDetail = import.meta.env.DEV && typeof payload.debug === "string"
      ? `\nDetail development: ${payload.debug}`
      : "";
    throw new Error(
      `${payload.error || `API merespons HTTP ${response.status}. Periksa endpoint dan konfigurasi backend.`}${developmentDetail}`,
    );
  }
  return payload;
}
