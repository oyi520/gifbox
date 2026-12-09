import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/client/main.ts"],
  bundle: true,
  outfile: "public/app.js",
  format: "esm",
  target: ["es2022"],
  minify: true,
  legalComments: "eof",
  sourcemap: false,
});
