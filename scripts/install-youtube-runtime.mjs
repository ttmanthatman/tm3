import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, createReadStream, existsSync, openSync } from "node:fs";
import { chmod, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const runtimeDir = fileURLToPath(new URL("../dist/youtube-runtime/", import.meta.url));
const ytDlpVersion = "2026.12.06";
const ffmpegRelease = "autobuild-2026-12-09-00-44";
const target = `${process.platform}-${process.arch}`;
const ytDlpAssets = {
  "linux-x64": ["yt-dlp_linux", "babeaad74de6d6457ea026b3934fff8de57e0d65a353d93895957af07c427046"],
  "linux-arm64": ["yt-dlp_linux_aarch64", "08f4e51c5b8ed97db1a9ee4b0a30d4865472223f8ebb8684dc343f726e2cac31"],
  "darwin-x64": ["yt-dlp_macos", "4cc85940e10e5d7f8705d1461dba87fda6d9f703fc3ea3de978349c4492c1417"],
  "darwin-arm64": ["yt-dlp_macos", "4cc85940e10e5d7f8705d1461dba87fda6d9f703fc3ea3de978349c4492c1417"]
};
const ffmpegAssets = {
  "linux-x64": ["ffmpeg-N-129710-g23f0980955-linux64-gpl", "d6ff81f7c7a3d9e42babd3c9f74726e96c0594c0db966a32972ec04451dab53b"],
  "linux-arm64": ["ffmpeg-N-129710-g23f0980955-linuxarm64-gpl", "e96dace012f57b52e13b58341c5124ee56b8c1568c1d74f9d93925d9dca0e04b"]
};

async function sha256(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

function checkCommand(command, versionArg, version) {
  const result = spawnSync(command, [versionArg], { encoding: "utf8", timeout: 12000 });
  return result.status === 0 && (!version || result.stdout.trim() === version);
}

function run(command, args, options) {
  const result = spawnSync(command, args, options);
  if (result.status !== 0) throw new Error(`${command} 执行失败`);
}

async function download(url, sha, file) {
  run("curl", [
    "--fail", "--silent", "--show-error", "--location", "--proto", "=https", "--proto-redir", "=https",
    "--retry", "2", "--retry-delay", "2", "--connect-timeout", "10", "--max-time", "180",
    "--max-filesize", "157286400", "--output", file, url
  ], { stdio: "inherit", timeout: 240000 });
  if (await sha256(file) !== sha) throw new Error("YouTube 播放依赖 SHA-256 校验失败");
}

async function installYtDlp(temp) {
  if (process.env.YOUTUBE_YT_DLP_PATH) {
    if (!checkCommand(process.env.YOUTUBE_YT_DLP_PATH, "--version")) throw new Error("YOUTUBE_YT_DLP_PATH 不可执行");
    return;
  }
  const asset = ytDlpAssets[target];
  if (!asset) throw new Error(`当前平台 ${target} 需要配置 YOUTUBE_YT_DLP_PATH`);
  const [name, sha] = asset;
  const dest = path.join(runtimeDir, "yt-dlp");
  if (existsSync(dest) && await sha256(dest) === sha && checkCommand(dest, "--version", ytDlpVersion)) return;
  const file = path.join(temp, "yt-dlp");
  console.log(`安装 YouTube 播放依赖 yt-dlp ${ytDlpVersion}`);
  await download(`https://github.com/yt-dlp/yt-dlp/releases/download/${ytDlpVersion}/${name}`, sha, file);
  await chmod(file, 0o755);
  if (!checkCommand(file, "--version", ytDlpVersion)) throw new Error("下载的 yt-dlp 无法运行");
  await rename(file, dest);
}

async function installFfmpeg(temp) {
  const dest = path.join(runtimeDir, "ffmpeg");
  if (checkCommand("ffmpeg", "-version") || checkCommand(dest, "-version")) return;
  const asset = ffmpegAssets[target];
  if (!asset) throw new Error(`当前平台 ${target} 需要在 PATH 中提供 ffmpeg`);
  const [name, sha] = asset;
  const archive = path.join(temp, "ffmpeg.tar.xz");
  const file = path.join(temp, "ffmpeg");
  console.log("安装 YouTube 播放依赖 FFmpeg");
  await download(`https://github.com/yt-dlp/FFmpeg-Builds/releases/download/${ffmpegRelease}/${name}.tar.xz`, sha, archive);
  const output = openSync(file, "wx", 0o755);
  try {
    run("tar", ["-xJOf", archive, `${name}/bin/ffmpeg`], { stdio: ["ignore", output, "inherit"], timeout: 60000 });
  } finally {
    closeSync(output);
  }
  if (!checkCommand(file, "-version")) throw new Error("下载的 FFmpeg 无法运行");
  await rename(file, dest);
}

if (!process.argv.includes("--for-build") || process.env.UPDATE_STATUS_PATH || process.env.NODE_ENV === "production") {
  if (existsSync(".env")) process.loadEnvFile();
  await mkdir(runtimeDir, { recursive: true });
  const temp = await mkdtemp(path.join(runtimeDir, ".install-"));
  try {
    await installYtDlp(temp);
    await installFfmpeg(temp);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
