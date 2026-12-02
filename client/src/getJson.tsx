export type GetResult<T> = { ok: true; data: T } | { ok: false; error: string };

export async function getJson<T>(url: string): Promise<GetResult<T>> {
  try {
    const res = await fetch(url);
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error ?? "Something went wrong." };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "Cannot reach the server. Check that it is running." };
  }
}

// Sends data to the server (create, edit, or an action button).
export async function sendJson<T>(
  method: "POST" | "PATCH",
  url: string,
  body: unknown,
): Promise<GetResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error ?? "Something went wrong." };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "Cannot reach the server. Check that it is running." };
  }
}