// All calls go to the same address the page was loaded from, so the login cookie is sent automatically.
export async function api(path, method = "GET", body) {
  let res;
  try {
    res = await fetch("/api" + path, {
      method,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "teamhours",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new Error(
      "Could not reach the server. Check your internet connection and try again.",
    );
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "/login")
    window.dispatchEvent(new Event("th-signed-out"));

  if (!res.ok) {
    const err = new Error(data.error || "Something went wrong. Try again.");
    err.status = res.status;
    throw err;
  }
  return data;
}

export const f1 = (n) =>
  (Math.round((Number(n) || 0) * 10) / 10).toLocaleString("en-IN", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

export const inr = (n) =>
  (n < 0 ? "-" : "") + "₹" + Math.abs(Math.round(n)).toLocaleString("en-IN");

export const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

export const nice = (d) =>
  new Date(d + "T00:00:00").toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  
export const addDays = (s, n) => {
  const d = new Date(s + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
