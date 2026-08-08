import type { AddressInfo } from "node:net";
import { app } from "../../src/app";

export interface TestServer {
  url: (path: string) => string;
  close: () => Promise<void>;
}

// Binds the Express app to an ephemeral port so route tests exercise the real HTTP stack
// (body parsing, middleware order, status codes, charset headers) rather than calling
// handlers directly. Node's built-in fetch is the client — no supertest dependency.
export async function startTestServer(): Promise<TestServer> {
  const server = app.listen(0);
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  const { port } = server.address() as AddressInfo;

  return {
    url: (path: string) => `http://127.0.0.1:${port}${path}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

export interface ApiResponse<T> {
  status: number;
  contentType: string | null;
  body: T;
}

export async function apiRequest<T = unknown>(
  url: string,
  init?: RequestInit
): Promise<ApiResponse<T>> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });

  const contentType = res.headers.get("content-type");
  const text = await res.text();
  return {
    status: res.status,
    contentType,
    body: (text ? JSON.parse(text) : undefined) as T,
  };
}
