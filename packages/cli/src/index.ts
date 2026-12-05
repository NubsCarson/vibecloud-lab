import { VIBECLOUD_API_PORT, VIBECLOUD_APP_PORT } from "@repo/contracts";

export interface CliStatusPayload {
  readonly ok: true;
  readonly apiPort: number;
  readonly appPort: number;
  readonly commands: readonly string[];
}

export function getCliStatus(): CliStatusPayload {
  return {
    ok: true,
    apiPort: VIBECLOUD_API_PORT,
    appPort: VIBECLOUD_APP_PORT,
    commands: ["status", "doctor"],
  };
}
