import { getCliStatus } from "./index.ts";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const status = getCliStatus();

if (asJson) {
  process.stdout.write(`${JSON.stringify(status)}\n`);
} else {
  process.stdout.write(
    `VibeCloud CLI ready (api:${String(status.apiPort)} app:${String(status.appPort)})\n`,
  );
}
