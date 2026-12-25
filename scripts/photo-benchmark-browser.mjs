import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import ts from "typescript";

const here = (relative) => new URL(relative, import.meta.url);

async function findBrowser() {
  const candidates = [
    process.env.CHROMIUM_BIN,
    process.env["ProgramFiles(x86)"] &&
      join(
        process.env["ProgramFiles(x86)"],
        "Microsoft/Edge/Application/msedge.exe",
      ),
    process.env.ProgramFiles &&
      join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe"),
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);

  if (process.env.LOCALAPPDATA) {
    const cache = join(process.env.LOCALAPPDATA, "ms-playwright");
    const entries = await readdir(cache).catch(() => []);
    const shells = entries
      .filter((name) => name.startsWith("chromium_headless_shell-"))
      .sort()
      .reverse();
    for (const shell of shells) {
      candidates.splice(
        process.env.CHROMIUM_BIN ? 1 : 0,
        0,
        join(
          cache,
          shell,
          "chrome-headless-shell-win64/chrome-headless-shell.exe",
        ),
      );
    }
  }

  for (const candidate of candidates) {
    if ((await stat(candidate).catch(() => undefined))?.isFile())
      return candidate;
  }
  throw new Error(
    "No Chromium binary found. Set CHROMIUM_BIN to its full path.",
  );
}

async function getProductionModule(name) {
  const source = await readFile(here(`../src/features/${name}.ts`), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });
  return outputText;
}

export async function runPhotoBenchmark({
  photos,
  browserScript,
  config,
  moduleNames = ["photoProcessing", "photoQuality", "photoRegion"],
}) {
  const [binary, script, compiledModules] = await Promise.all([
    findBrowser(),
    readFile(browserScript, "utf8"),
    Promise.all(
      moduleNames.map(async (name) => [
        `/module/${name}.js`,
        await getProductionModule(name),
      ]),
    ),
  ]);
  const modules = new Map([...compiledModules, ["/runner.js", script]]);
  const token = randomUUID();
  const completion = Promise.withResolvers();

  const server = createServer(async (request, response) => {
    const path = (request.url || "").split("?")[0];
    if (request.method === "POST" && path === `/result/${token}`) {
      try {
        const body = [];
        let size = 0;
        for await (const chunk of request) {
          size += chunk.length;
          if (size > 1_000_000) throw new Error("Unexpectedly large result");
          body.push(chunk);
        }
        const data = JSON.parse(Buffer.concat(body).toString("utf8"));
        response.writeHead(204).end();
        if (data.error) completion.reject(new Error(data.error));
        else completion.resolve(data);
      } catch (error) {
        response.writeHead(400).end();
        completion.reject(error);
      }
      return;
    }

    const photo =
      path.startsWith("/photo/") && photos.get(path.slice("/photo/".length));
    const moduleSource = modules.get(path) ?? modules.get(`${path}.js`);
    if (photo) {
      response
        .writeHead(200, { "Content-Type": photo.type ?? "image/jpeg" })
        .end(photo.bytes);
    } else if (moduleSource !== undefined) {
      response
        .writeHead(200, { "Content-Type": "text/javascript" })
        .end(moduleSource);
    } else if (path === "/config") {
      response
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(config));
    } else if (path === "/" && request.url === `/?token=${token}`) {
      response
        .writeHead(200, { "Content-Type": "text/html" })
        .end(
          '<!doctype html><meta charset="utf-8"><script type="module" src="/runner.js"></script>',
        );
    } else {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const { port } = server.address();
  const flags = [
    "--headless",
    "--disable-gpu",
    "--no-first-run",
    "--disable-background-networking",
    "--incognito",
  ];
  if (typeof process.getuid === "function" && process.getuid() === 0)
    flags.push("--no-sandbox");
  const child = spawn(
    binary,
    [...flags, `http://127.0.0.1:${port}/?token=${token}`],
    { stdio: ["ignore", "ignore", "pipe"], windowsHide: true },
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr = (stderr + chunk).slice(-4_000);
  });
  child.once("error", completion.reject);
  child.once("exit", (code, signal) =>
    completion.reject(
      new Error(`Chromium exited early (${code ?? signal}): ${stderr}`),
    ),
  );
  const timer = setTimeout(
    () =>
      completion.reject(
        new Error(`Chromium did not complete the benchmark: ${stderr}`),
      ),
    60_000,
  );

  try {
    return await completion.promise;
  } finally {
    clearTimeout(timer);
    child.kill();
    server.closeAllConnections();
    server.close();
  }
}
