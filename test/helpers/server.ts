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
  // Exposed for the auth tests, which assert on Set-Cookie and feed the value back as a
  // Cookie header on the next request.
  headers: Headers;
  body: T;
}

// The whole API sits behind requireAuth, so every route test needs a session. Rather than
// touching ~120 call sites — or adding a test-only auth bypass, which would leave the real
// middleware almost untested and is one leaked env var away from disabling authorization in
// production — each test file logs in once and parks the cookie here.
//
// Module-level mutable state in a helper is normally a smell. It is safe here because
// `npm test` runs with --test-concurrency=1 (see CLAUDE.md), so exactly one test executes at
// a time.
let defaultCookie: string | null = null;

export function setDefaultCookie(cookie: string | null): void {
  defaultCookie = cookie;
}

// Logs in and returns the cookie, without installing it — callers that want it applied to
// every subsequent request pass it to setDefaultCookie. Authorization tests keep several of
// these side by side to impersonate different users.
export async function loginAs(
  server: TestServer,
  username: string,
  password: string
): Promise<string> {
  const res = await fetch(server.url("/api/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.status.toString().startsWith("2")) {
    throw new Error(`login failed for ${username}: ${res.status} ${await res.text()}`);
  }
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error(`login for ${username} returned no Set-Cookie`);
  return setCookie.split(";")[0];
}

export async function apiRequest<T = unknown>(
  url: string,
  init?: RequestInit
): Promise<ApiResponse<T>> {
  const headers = { "Content-Type": "application/json", ...(init?.headers ?? {}) } as Record<
    string,
    string
  >;
  // An explicit Cookie always wins, so a test can act as somebody other than the default user
  // — or as nobody at all, to assert the 401.
  if (defaultCookie && !("Cookie" in headers)) {
    headers.Cookie = defaultCookie;
  }

  const res = await fetch(url, { ...init, headers });

  const contentType = res.headers.get("content-type");
  const text = await res.text();
  return {
    status: res.status,
    contentType,
    headers: res.headers,
    body: (text ? JSON.parse(text) : undefined) as T,
  };
}
