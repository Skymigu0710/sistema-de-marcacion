// Preparación local en un solo paso: npm run setup
// Crea .env (sin pisar uno existente), levanta PostgreSQL en Docker, aplica migraciones y carga los planes.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const isWin = process.platform === "win32";

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: isWin, ...opts });
  if (r.status !== 0) {
    console.error(`\nFalló: ${cmd} ${args.join(" ")}`);
    process.exit(r.status ?? 1);
  }
}

// 1. Archivo .env
if (!existsSync(".env")) {
  copyFileSync(".env.example", ".env");
  const secret = randomBytes(32).toString("hex");
  writeFileSync(".env", readFileSync(".env", "utf8").replace(/SESSION_SECRET=.*/, `SESSION_SECRET="${secret}"`));
  console.log("Archivo .env creado con un SESSION_SECRET nuevo.");
} else {
  console.log("Ya existe .env, no se modifica.");
}

// 2. Docker
const docker = spawnSync("docker", ["info"], { stdio: "ignore", shell: isWin });
if (docker.status !== 0) {
  console.error("\nDocker no está corriendo. Abre Docker Desktop, espera a que diga 'Engine running' y repite: npm run setup");
  process.exit(1);
}
run("docker", ["compose", "up", "-d", "--wait"]);

// 3. Base de datos
run("npx", ["prisma", "generate"]);
run("npx", ["prisma", "migrate", "deploy"]);
run("npx", ["tsx", "prisma/seed.ts"]);

console.log("\nListo. Ejecuta: npm run dev   y abre http://localhost:3000");
