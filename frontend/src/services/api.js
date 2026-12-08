
// ========================================
// API BASE URL
// ========================================

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"
)
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");
  

// ========================================
// NORMALIZE API PATH
// ========================================

function normalizePath(path) {
  let cleanPath = String(path || "").trim();

  cleanPath = cleanPath.replace(/^\/+/, "");
  cleanPath = cleanPath.replace(/^api\/+/i, "");
  cleanPath = cleanPath.replace(/\/+$/, "");

  return cleanPath;
}

// Django URLs end with "/" - the slash goes BEFORE the query string:
// "bills?today=1" and "bills/?today=1" both become ".../api/bills/?today=1"
function buildUrl(path) {
  const [route, ...rest] = String(path || "").split("?");
  const cleanRoute = normalizePath(route);

  if (!cleanRoute) return "";

  const query = rest.join("?");

  return `${API_BASE_URL}/api/${cleanRoute}/${query ? `?${query}` : ""}`;
}


// ========================================
// COMMON API REQUEST
// ========================================

export async function api(
  path,
  {
    method = "GET",
    body,
    token = sessionStorage.getItem("token"),
  } = {}
) {
  const url = buildUrl(path);

  if (!url) {
    return {
      ok: false,
      status: 0,
      data: {
        detail: "API path is required.",
      },
    };
  }

  try {
    const headers = {};

    if (!(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const options = {
      method: method.toUpperCase(),
      headers,
    };

    if (body !== undefined) {
      options.body =
        body instanceof FormData
          ? body
          : JSON.stringify(body);
    }

    const response = await fetch(url, options);

    const responseText = await response.text();

    let data = {};

    if (responseText) {
      try {
        data = JSON.parse(responseText);
      } catch {
        data = {
          detail: responseText,
        };
      }
    }

    if (!response.ok) {
      console.error("API Error:", {
        method: options.method,
        url,
        status: response.status,
        data,
      });
    }

    return {
      ok: response.ok,
      status: response.status,
      data,
    };

  } catch (error) {
    console.error("API Request Error:", error);

    return {
      ok: false,
      status: 0,
      data: {
        detail: "Cannot reach server. Is the backend running?",
      },
    };
  }
}


// ========================================
// FIELD VALIDATION ERRORS
// ========================================

export function fieldErrors(data) {
  const out = {};

  Object.entries(data || {}).forEach(([key, value]) => {
    if (key === "detail") {
      return;
    }

    if (Array.isArray(value)) {
      out[key] = value[0];
    } else if (typeof value === "object" && value !== null) {
      out[key] = JSON.stringify(value);
    } else {
      out[key] = String(value);
    }
  });

  return out;
}


// ========================================
// LOGIN API
// ========================================

export async function login(username, password) {
  const result = await api("auth/login/", {
    method: "POST",
    token: null,
    body: {
      username,
      password,
    },
  });

  if (result.ok && result.data.access) {
    sessionStorage.setItem("token", result.data.access);

    if (result.data.refresh) {
      sessionStorage.setItem("refresh", result.data.refresh);
    }
  }

  return result;
}


// ========================================
// LOGOUT
// ========================================

export function logout() {
  sessionStorage.removeItem("token");
  sessionStorage.removeItem("refresh");
}


// ========================================
// ERROR MESSAGE
// ========================================

export function errorMessage(
  data,
  fallback = "Something went wrong. Please try again."
) {
  if (!data) {
    return fallback;
  }

  if (typeof data.detail === "string") {
    return data.detail;
  }

  for (const value of Object.values(data)) {
    const first = Array.isArray(value) ? value[0] : value;

    if (typeof first === "string") {
      return first;
    }
  }

  return fallback;
}

/**
 * Download a file (CSV export) with the login token.
 * Returns { ok, message }.
 */
export async function downloadFile(path, filename) {
  const token = sessionStorage.getItem("token");

  try {
    const res = await fetch(buildUrl(path), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

    if (!res.ok) {
      let data = {};
      try { data = await res.json(); } catch { /* not json */ }
      return { ok: false, message: errorMessage(data, "Download failed") };
    }

    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    return { ok: true };
  } catch {
    return { ok: false, message: "Cannot reach server. Is the backend running?" };
  }
}
