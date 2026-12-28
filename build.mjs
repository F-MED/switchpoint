import { build } from "esbuild";
import { copyFile } from "node:fs/promises";
const options = {
  bundle: true,
  minify: true,
  legalComments: "eof",
  target: "es2022",
};
await build({
  ...options,
  entryPoints: ["app/client.tsx"],
  outfile: "dist/client.js",
  platform: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
});
await copyFile("app/globals.css", "dist/styles.css");
await build({
  ...options,
  entryPoints: ["server.mjs"],
  outfile: "dist/server.mjs",
  format: "esm",
  platform: "node",
});
