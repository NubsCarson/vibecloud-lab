import { runCli } from "./runner.ts";

async function readStdinText(): Promise<string> {
  if (process.stdin.isTTY) {
    return "";
  }
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin as AsyncIterable<Buffer | string>) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const asJson = argv.includes("--json");
  const isGitCred = argv[0] === "git-credential";
  const stdinText = isGitCred ? await readStdinText() : "";
  const result = await runCli(argv, { stdinText });

  if (asJson) {
    process.stdout.write(`${JSON.stringify(result.payload)}\n`);
  } else if (result.text.length > 0) {
    process.stdout.write(result.text);
  }
  process.exitCode = result.exitCode;
}

await main();
