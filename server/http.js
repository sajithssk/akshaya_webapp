export class ApiError extends Error {
  constructor(status, code, extra) {
    super(code);
    this.status = status;
    this.body = { error: code, ...extra };
  }
}

export function json(body, status = 200, cookies = []) {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  cookies.forEach((c) => headers.append("Set-Cookie", c));
  return new Response(JSON.stringify(body), { status, headers });
}

const MAX_BODY = 64 * 1024;

async function readText(request) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + decoder.decode();
    size += value.length;
    if (size > MAX_BODY) {
      await reader.cancel();
      throw new ApiError(413, "tooBig");
    }
    out += decoder.decode(value, { stream: true });
  }
}

export async function readJson(request) {
  if (!(request.headers.get("Content-Type") || "").startsWith("application/json")) throw new ApiError(415, "badRequest");
  if (Number(request.headers.get("Content-Length")) > MAX_BODY) throw new ApiError(413, "tooBig");
  const raw = await readText(request);
  try {
    const body = JSON.parse(raw);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch { /* reported below */ }
  throw new ApiError(400, "badRequest");
}

export function readCookie(request, name) {
  const found = (request.headers.get("Cookie") || "").split(/;\s*/).find((c) => c.startsWith(name + "="));
  return found ? found.slice(name.length + 1) : "";
}
