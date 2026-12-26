import type { Profile } from "../types";

export const API = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:8000";
const KEY = "twiggy_token";
export const getToken = (): string | null => localStorage.getItem(KEY);
export const setToken = (t: string | null): void => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY));

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}), ...init.headers },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.detail?.[0]?.msg ?? body.detail ?? body.message ?? `HTTP ${r.status}`);
  return body as T;
}

export const getProfile = () => api<Profile>("/api/profile");

export interface SseEvent { event: string; data: any }

/** POST + SSE over fetch (EventSource cannot send headers or a body). */
export async function* streamSse(path: string, body: unknown, signal?: AbortSignal): AsyncGenerator<SseEvent> {
  const r = await fetch(`${API}${path}`, {
    method: "POST", signal, body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", Accept: "text/event-stream", Authorization: `Bearer ${getToken()}` },
  });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  yield* parseSse(r.body);
}

export async function* parseSse(stream: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      let event = "message";
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      if (data.length) yield { event, data: JSON.parse(data.join("\n")) };
    }
  }
}
