import { NextResponse } from "next/server";
import { flushPush } from "./push";

/** An error whose message is safe to show to the user. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** Wraps a route handler so thrown ApiErrors become JSON error responses. */
export function route(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    try {
      const data = await fn(req);
      // Alerts this request wrote go out to phones now, without holding up the reply.
      flushPush().catch(() => {});
      if (data instanceof Response) return data;
      return NextResponse.json(data ?? { ok: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const retryAfter = err.extra?.retryAfter;
        // Rate-limited replies say when to try again, the standard way (Retry-After, in seconds).
        const headers = typeof retryAfter === "number" ? { "Retry-After": String(retryAfter) } : undefined;
        return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status, headers });
      }
      console.error("[kunect] unexpected error", err);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}

/** Reads a JSON body, returning {} when the body is missing or invalid. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
