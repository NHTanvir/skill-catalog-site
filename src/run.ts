import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "./build.js";
import { serve } from "./serve.js";
import { ConfigError } from "./sources.js";

export interface Io {
  out: (text: string) => void;
  err: (text: string) => void;
}

const USAGE = `skill-catalog-site <command> [options]

Commands:
  build   fetch the sources and write the static site
  serve   preview a built site on http://127.0.0.1:<port>

Options:
  --sources <file>   default: sources.yaml
  --out <dir>        default: dist
  --cache <dir>      git cache, default: .cache next to the sources file
  --port <n>         serve only, default: 8000

Private repositories: set GITHUB_TOKEN.`;

export function run(argv: string[], io: Io = { out: console.log, err: console.error }): number {
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        sources: { type: "string", default: "sources.yaml" },
        out: { type: "string", default: "dist" },
        cache: { type: "string" },
        port: { type: "string", default: "8000" },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    io.err((error as Error).message);
    return 2;
  }
  const [command] = parsed.positionals;
  const { values } = parsed;
  if (!command || values.help) {
    io.out(USAGE);
    return command || values.help ? 0 : 2;
  }
  try {
    if (command === "build") {
      const result = build({
        sourcesFile: resolve(String(values.sources)),
        out: resolve(String(values.out)),
        cache: typeof values.cache === "string" ? resolve(values.cache) : undefined,
        token: process.env.GITHUB_TOKEN,
      });
      const invalid = result.skills.filter((s) => !s.valid).length;
      io.out(
        `built ${result.skills.length} skills (${invalid} flagged invalid) into ${values.out}`,
      );
      return 0;
    }
    if (command === "serve") {
      const port = Number(values.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        io.err("--port must be a number from 1 to 65535");
        return 2;
      }
      serve(resolve(String(values.out)), port);
      io.out(`serving ${values.out} on http://127.0.0.1:${port}`);
      return -1;
    }
    io.err(`unknown command '${command}'\n${USAGE}`);
    return 2;
  } catch (error) {
    io.err(`error: ${(error as Error).message}`);
    return error instanceof ConfigError ? 2 : 1;
  }
}
