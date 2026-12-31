import { handleClientError } from "../src/api/handlers.js";
import { internalError, toResponse } from "./_lib/http.js";
import { supabaseStore } from "./_lib/store.js";

/** POST /api/error: records an error a player's page hit. */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return toResponse({
      status: 400,
      body: { error: "invalid-request", message: "the body must be JSON" },
    });
  }
  try {
    return toResponse(
      await handleClientError({ body }, { store: supabaseStore }),
    );
  } catch (cause) {
    return internalError(cause);
  }
}
