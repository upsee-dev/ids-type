// 「字を作る」で使う字形の合成エンジン（han-compose, MIT）を、アプリの WebView で動く
// 1枚の HTML にまとめて native/src/composer/composerHtml.ts へ書き出す。
//
//   cd native && npm run build:composer
//
// han-compose は npm に無いので、決めたコミットを取ってきてその js/ を esbuild で束ねる。
// エンジンは Intl.Segmenter・structuredClone・DecompressionStream などブラウザの API を使い、
// Hermes では動かないため、アプリでは見えない WebView の中で動かす（src/composer/Composer.tsx）。
//
// 部品の輪郭とレイアウト（export、ゴシック体だけで約146MB）は大きすぎて同梱できないので、
// 作者が公開している export を字を作るときに必要な分だけ読む（EXPORTS）。
// export の URL はファイルが変わらない版付きの URL。版を上げるときは HAN_COMPOSE_COMMIT と一緒に変える。
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const HAN_COMPOSE_COMMIT = "1b7f73e252d204772e6a04faf79e0a5f87c315d3";
export const EXPORTS = {
  sans: "https://ids-input-composer.mkpoli.workers.dev/6290a89809fd-sans-compose-layout-v4-f7/",
  serif: "https://ids-input-composer.mkpoli.workers.dev/6290a89809fd-serif-compose-layout-v4-serif-f7/",
};
// export に無い字（拡張漢字の一部など）の輪郭。リポジトリの data/ を jsDelivr から同じコミットで読む
const DATA_ROOT = `https://cdn.jsdelivr.net/gh/mkpoli/han-compose@${HAN_COMPOSE_COMMIT}/js/data/`;
const ESBUILD = "esbuild@0.25.10";

const native = fileURLToPath(new URL("..", import.meta.url));
const work = join(process.env.HAN_COMPOSE_WORK ?? join(tmpdir(), "han-compose-build"), HAN_COMPOSE_COMMIT.slice(0, 12));
const repo = join(work, "repo");
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ["ignore", "inherit", "inherit"] });

if (!existsSync(join(repo, "js", "data", "unicode"))) {
  mkdirSync(work, { recursive: true });
  if (!existsSync(repo)) run("git", ["clone", "--quiet", "--filter=blob:none", "--no-checkout", "https://github.com/mkpoli/han-compose.git", "repo"], work);
  run("git", ["sparse-checkout", "set", "--no-cone", "/js/", "/LICENSE", "/docs/licensing.md", "/data/sources/", "/data/unicode/", "/data/palette/", "/data/licences/",
    ...["wan-shan.json", "numbered-forms.json", "numbered-sans-outlines.json.gz", "custom-forms.json.gz", "custom-components.json.gz", "custom-forms.json", "custom-forms.tsv", "custom-forms.csv", "numbered-five-context.json"].map(n => `/data/${n}`),
    "/src/han_compose/rate_forms/", "/src/han_compose/wheat-face-cuts.json"], repo);
  run("git", ["checkout", "--quiet", HAN_COMPOSE_COMMIT], repo);
  run("node", ["scripts/data.mjs"], join(repo, "js"));
}
const js = join(repo, "js");
if (!existsSync(join(js, "node_modules", "clipper-lib"))) run("npm", ["install", "--silent", "--no-save", "--ignore-scripts", "clipper-lib@6.4.2", "d3-contour@4.0.2"], js);

const entry = join(work, "entry.mjs");
writeFileSync(entry, `export { fromUrl, compose } from ${JSON.stringify(join(js, "src", "loader.js"))}\nexport { drawingSvg } from ${JSON.stringify(join(js, "src", "drawing-svg.js"))}\n`);
const bundle = join(work, "bundle.js");
// import.meta.url は DATA_ROOT の1つ下を指すようにする（エンジンは "../data/" を付けて読む）
run("npx", ["-y", ESBUILD, entry, "--bundle", "--format=iife", "--global-name=HanCompose", "--platform=browser", "--target=es2020", "--minify", "--legal-comments=none",
  `--define:import.meta.url=${JSON.stringify(DATA_ROOT + "src/x.js")}`, `--outfile=${bundle}`, "--log-level=warning"], native);

const page = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body><script>${readFileSync(bundle, "utf8").replace(/<\/script/gi, "<\\/script")}</script><script>
(function () {
  var EXPORTS = ${JSON.stringify(EXPORTS)};
  var sources = {};
  function post(message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
  function png(svg, size) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () {
        var canvas = document.createElement("canvas"); canvas.width = size; canvas.height = size;
        var context = canvas.getContext("2d"); context.fillStyle = "#ffffff"; context.fillRect(0, 0, size, size);
        context.drawImage(image, 0, 0, size, size);
        resolve(canvas.toDataURL("image/png").slice("data:image/png;base64,".length));
      };
      image.onerror = function () { reject(new Error("png")); };
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
  }
  async function handle(request) {
    var style = EXPORTS[request.style] ? request.style : "sans";
    var source = sources[style] || (sources[style] = HanCompose.fromUrl(EXPORTS[style]));
    var drawing = await HanCompose.compose(source, request.ids, { fontStyle: style });
    var svg = HanCompose.drawingSvg(drawing, { size: 1000, padding: 0.06 });
    var result = { id: request.id, ok: true, svg: svg, kanjivg: !!drawing.kanjivg, approximate: drawing.approximate || [] };
    if (request.png) result.png = await png(HanCompose.drawingSvg(drawing, { size: request.png, padding: 0.06, background: "#ffffff" }), request.png);
    return result;
  }
  function receive(event) {
    var request; try { request = JSON.parse(event.data); } catch (e) { return; }
    if (!request || typeof request.ids !== "string") return;
    handle(request).then(post, function (error) { post({ id: request.id, ok: false, error: String(error && (error.name || error.message) || error) }); });
  }
  window.addEventListener("message", receive);
  document.addEventListener("message", receive);
  post({ ready: true });
})();
</script></body></html>`;

const outDir = join(native, "src", "composer");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "composerHtml.ts"), `// 自動生成: native/scripts/build-composer.mjs（han-compose ${HAN_COMPOSE_COMMIT}, MIT）。直接編集しないこと。\nexport const COMPOSER_HTML = ${JSON.stringify(page)};\n`);

// 設定のライセンス表示に載せる文言。コードは MIT、合成した字形は使った部品の出典に従う
const licence = `字を作る（字形の合成）: han-compose / mkpoli（MIT License）
https://github.com/mkpoli/han-compose （コミット ${HAN_COMPOSE_COMMIT.slice(0, 12)}）
部品の輪郭とレイアウトは作者が公開する export を、字を作るときに必要な分だけ読み込みます。
${Object.values(EXPORTS).join("\n")}
ゴシック体: Noto Sans CJK JP・Plangothic（SIL Open Font License 1.1）。明朝体: Noto Serif CJK JP・WenJin Mincho（SIL OFL 1.1）・Jigmo（CC0 1.0）。
部品の切り出しに KanjiVG（Copyright (C) 2009-2013 Ulrich Apel, CC BY-SA 3.0, https://kanjivg.tagaini.net/）を使った字形は CC BY-SA 3.0 です。
分解: BabelStone IDS、cjkvi-variants。

${readFileSync(join(repo, "LICENSE"), "utf8")}`;
writeFileSync(join(native, "assets", "composer-license.json"), JSON.stringify(licence) + "\n");
console.log(`composer: ${(page.length / 1e6).toFixed(2)} MB → src/composer/composerHtml.ts`);
