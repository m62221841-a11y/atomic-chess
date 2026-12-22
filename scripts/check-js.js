"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ignored = new Set(["node_modules", ".git", ".gerdoo"]);
const files = [];

function collect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) collect(fullPath);
    else if (entry.isFile() && fullPath.endsWith(".js")) files.push(fullPath);
  }
}

collect(process.cwd());

const stockfishBin = path.join(process.cwd(), "node_modules", "stockfish", "bin");
for (const asset of ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"]) {
  const assetPath = path.join(stockfishBin, asset);
  if (!fs.existsSync(assetPath)) {
    console.error("Missing Stockfish browser asset:", assetPath);
    process.exit(1);
  }
}

for (const file of files) {
  const normalized = path.relative(process.cwd(), file).split(path.sep).join("/");
  const isBrowserModule = normalized.startsWith("public/js/");
  const args = isBrowserModule
    ? ["--input-type=module", "--check"]
    : ["--check", file];

  const result = spawnSync(process.execPath, args, {
    input: isBrowserModule ? fs.readFileSync(file, "utf8") : undefined,
    encoding: "utf8"
  });

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);

  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status || 1);
}

console.log(`JavaScript syntax OK (${files.length} files)`);
