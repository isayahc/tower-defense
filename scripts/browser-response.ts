import type { Response } from "playwright";

type ErrorBody = { error?: { code?: string } } | null;

/** Distinguish a navigation-aborted body from malformed or empty server JSON. */
export async function auditedBody(
  response: Response,
  interruptedByRestartReload: () => boolean,
): Promise<{ body: ErrorBody; interruptedByReload: boolean }> {
  let bytes: Buffer;
  try {
    bytes = await response.body();
  } catch {
    return { body: null, interruptedByReload: interruptedByRestartReload() };
  }
  try {
    return { body: JSON.parse(bytes.toString()) as ErrorBody, interruptedByReload: false };
  } catch {
    return { body: null, interruptedByReload: false };
  }
}

/** Only read-only runtime unavailability during a deliberate restart is expected. */
export function expectedRestartRead(
  path: string,
  status: number,
  name: unknown,
  duringRestart: boolean,
  result: Awaited<ReturnType<typeof auditedBody>>,
): boolean {
  return (
    duringRestart &&
    path === "/api/runtime" &&
    status === 503 &&
    [
      "astra.game_read_match",
      "astra.game_list_matches",
      "astra.game_science_catalog",
      "astra.game_manufacturing_catalog",
    ].includes(String(name)) &&
    (result.interruptedByReload ||
      ["UNAVAILABLE", "SCHEDULER_UNAVAILABLE"].includes(result.body?.error?.code ?? ""))
  );
}
