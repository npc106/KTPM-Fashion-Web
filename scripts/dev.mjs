import { spawn } from "node:child_process";

console.log("\x1b[36m%s\x1b[0m", "Starting Fashion House Backend & Frontend concurrently...");

const server = spawn("npm", ["run", "dev:server"], {
  stdio: "inherit",
  shell: true,
});

const client = spawn("npm", ["run", "dev"], {
  stdio: "inherit",
  shell: true,
});

function cleanup() {
  console.log("\nStopping all services...");
  try {
    server.kill();
  } catch {}
  try {
    client.kill();
  } catch {}
  process.exit();
}

process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);
process.on("exit", cleanup);

