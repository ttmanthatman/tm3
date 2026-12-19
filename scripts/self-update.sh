#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-$(pwd)}"
REPO_URL="${UPDATE_REPO_URL:-${REPO_URL:-https://github.com/ttmanthatman/tm3.git}}"
BRANCH="${UPDATE_BRANCH:-${BRANCH:-main}}"
UPDATE_COMMIT="${UPDATE_COMMIT:-}"
PM2_APP="${UPDATE_PM2_APP:-${APP_NAME:-team-chat}}"
RESTART_MODE="${UPDATE_RESTART_MODE:-pm2}"
RESTART_COMMAND="${UPDATE_RESTART_COMMAND:-}"
STATUS_PATH="${UPDATE_STATUS_PATH:-${APP_DIR}/storage/update-status.json}"
LOG_PATH="${UPDATE_LOG_PATH:-${APP_DIR}/storage/update.log}"
export UPDATE_STATUS_PATH="$STATUS_PATH"
BRANCH_CONFIG_PATH="${UPDATE_BRANCH_CONFIG_PATH:-${APP_DIR}/storage/update-branch.json}"
CLONE_ATTEMPTS="${UPDATE_CLONE_ATTEMPTS:-3}"
BUILD_NODE_MAX_OLD_SPACE_SIZE="${UPDATE_NODE_MAX_OLD_SPACE_SIZE:-768}"

if [ "${SELF_UPDATE_RUNNER_COPY:-}" != "1" ]; then
  runner_copy="$(mktemp "${TMPDIR:-/tmp}/team-chat-self-update.XXXXXX.sh")"
  cp "$0" "$runner_copy"
  chmod 700 "$runner_copy"
  SELF_UPDATE_RUNNER_COPY=1 SELF_UPDATE_RUNNER_PATH="$runner_copy" exec bash "$runner_copy"
fi

mkdir -p "$(dirname "$STATUS_PATH")" "$(dirname "$LOG_PATH")"
export NPM_CONFIG_CACHE="${NPM_CONFIG_CACHE:-${APP_DIR}/storage/npm-cache}"
mkdir -p "$NPM_CONFIG_CACHE"

write_status() {
  local state="$1"
  local progress="$2"
  local detail="$3"
  UPDATE_STATE="$state" UPDATE_PROGRESS="$progress" UPDATE_DETAIL="$detail" UPDATE_STATUS_PATH="$STATUS_PATH" node --input-type=module <<'NODE'
import fs from "node:fs";
import path from "node:path";
const payload = {
  state: process.env.UPDATE_STATE,
  progress: Number(process.env.UPDATE_PROGRESS || 0),
  detail: process.env.UPDATE_DETAIL || "",
  updatedAt: new Date().toISOString()
};
const statusPath = process.env.UPDATE_STATUS_PATH;
const tempPath = `${statusPath}.${process.pid}.tmp`;
fs.mkdirSync(path.dirname(statusPath), { recursive: true });
fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`);
fs.renameSync(tempPath, statusPath);
NODE
}

CURRENT_STEP="准备更新"

log_step() {
  local progress="$1"
  local detail="$2"
  CURRENT_STEP="$detail"
  printf '[%s] %s\n' "$(date -Iseconds)" "$detail" >>"$LOG_PATH"
  write_status "running" "$progress" "$detail"
}

fail_step() {
  local detail="$1"
  printf '[%s] %s\n' "$(date -Iseconds)" "$detail" >>"$LOG_PATH"
  write_status "failed" 100 "$detail"
  exit 1
}

require_command() {
  local command_name="$1"
  if ! command -v "$command_name" >/dev/null 2>&1; then
    fail_step "更新失败：服务器缺少 ${command_name} 命令"
  fi
}

run_logged() {
  local progress="$1"
  local detail="$2"
  shift 2
  log_step "$progress" "$detail"
  "$@" >>"$LOG_PATH" 2>&1
}

run_node_logged() {
  local progress="$1"
  local detail="$2"
  shift 2
  log_step "$progress" "$detail"
  if [ -n "$BUILD_NODE_MAX_OLD_SPACE_SIZE" ] && [ -z "${NODE_OPTIONS:-}" ]; then
    NODE_OPTIONS="--max-old-space-size=${BUILD_NODE_MAX_OLD_SPACE_SIZE}" "$@" >>"$LOG_PATH" 2>&1
  else
    "$@" >>"$LOG_PATH" 2>&1
  fi
}

log_resources() {
  printf '[%s] 资源概况\n' "$(date -Iseconds)" >>"$LOG_PATH"
  if command -v free >/dev/null 2>&1; then
    free -h >>"$LOG_PATH" 2>&1 || true
  fi
  df -h "$APP_DIR" "${TMPDIR:-/tmp}" >>"$LOG_PATH" 2>&1 || true
  if [ -n "$BUILD_NODE_MAX_OLD_SPACE_SIZE" ]; then
    printf '[%s] 构建 Node 内存上限：%s MB（可用 UPDATE_NODE_MAX_OLD_SPACE_SIZE 调整，留空则不设置）\n' "$(date -Iseconds)" "$BUILD_NODE_MAX_OLD_SPACE_SIZE" >>"$LOG_PATH"
  fi
}

clone_repo() {
  local attempt=1
  local max_attempts="$CLONE_ATTEMPTS"
  if ! [[ "$max_attempts" =~ ^[0-9]+$ ]] || [ "$max_attempts" -lt 1 ]; then
    max_attempts=3
  fi

  case "$REPO_URL" in
    https://github.com/*)
      # 服务器全局 git 配置（过期令牌、url.insteadOf 重写、凭据助手）会把公开仓库的
      # 匿名 HTTPS 访问拦成 401；对 GitHub 公开地址清空全局配置并禁止交互式询问。
      export GIT_TERMINAL_PROMPT=0 GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
      ;;
  esac

  log_step 8 "检查 GitHub 连接"
  if git -c http.version=HTTP/1.1 ls-remote --exit-code --heads "$REPO_URL" "$BRANCH" >>"$LOG_PATH" 2>&1; then
    while [ "$attempt" -le "$max_attempts" ]; do
      log_step 12 "下载最新代码（第 ${attempt}/${max_attempts} 次）"
      if git -c http.version=HTTP/1.1 clone --depth 1 --single-branch --branch "$BRANCH" "$REPO_URL" "$RELEASE_DIR" >>"$LOG_PATH" 2>&1; then
        return 0
      fi
      if [ "$attempt" -lt "$max_attempts" ]; then
        printf '[%s] 下载失败，5 秒后重试\n' "$(date -Iseconds)" >>"$LOG_PATH"
        rm -rf "$RELEASE_DIR"
        sleep 5
      fi
      attempt=$((attempt + 1))
    done
  fi

  # git 通道不可用（401/网络拦截）时回退到 codeload 压缩包：与版本检查使用的
  # api.github.com 同族， git 协议被中间设备干扰时通常仍可达。
  download_tarball
}

download_tarball() {
  local repo_path="${REPO_URL#https://github.com/}"
  repo_path="${repo_path%.git}"
  if [ "$repo_path" = "$REPO_URL" ] || ! [[ "$repo_path" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
    printf '[%s] 仓库地址不是 GitHub HTTPS 形式，无法使用压缩包回退：%s\n' "$(date -Iseconds)" "$REPO_URL" >>"$LOG_PATH"
    return 1
  fi
  log_step 12 "git 通道不可用，改用压缩包下载最新代码"
  rm -rf "$RELEASE_DIR"
  local tarball="$TMP_DIR/repo.tar.gz"
  local ref="${UPDATE_COMMIT:-refs/heads/${BRANCH}}"
  if ! curl -fsSL --retry 3 --retry-delay 5 -o "$tarball" "https://codeload.github.com/${repo_path}/tar.gz/${ref}" >>"$LOG_PATH" 2>&1; then
    return 1
  fi
  mkdir -p "$RELEASE_DIR"
  tar -xzf "$tarball" -C "$RELEASE_DIR" --strip-components=1 >>"$LOG_PATH" 2>&1
}

checkout_target() {
  if [ -z "$UPDATE_COMMIT" ] || [ ! -d "$RELEASE_DIR/.git" ]; then
    return 0
  fi
  log_step 16 "检出指定提交 ${UPDATE_COMMIT}"
  if git -C "$RELEASE_DIR" -c http.version=HTTP/1.1 fetch --depth 1 origin "$UPDATE_COMMIT" >>"$LOG_PATH" 2>&1 \
    && git -C "$RELEASE_DIR" checkout --detach FETCH_HEAD >>"$LOG_PATH" 2>&1; then
    return 0
  fi
  printf '[%s] 按提交直接拉取失败，改为加深分支历史后检出\n' "$(date -Iseconds)" >>"$LOG_PATH"
  git -C "$RELEASE_DIR" -c http.version=HTTP/1.1 fetch --deepen=200 origin "$BRANCH" >>"$LOG_PATH" 2>&1 || true
  if git -C "$RELEASE_DIR" checkout --detach "$UPDATE_COMMIT" >>"$LOG_PATH" 2>&1; then
    return 0
  fi
  git -C "$RELEASE_DIR" -c http.version=HTTP/1.1 fetch --unshallow origin "$BRANCH" >>"$LOG_PATH" 2>&1 || true
  git -C "$RELEASE_DIR" checkout --detach "$UPDATE_COMMIT" >>"$LOG_PATH" 2>&1
}

trap 'code=$?; printf "[%s] 更新失败：%s，退出码 %s\n" "$(date -Iseconds)" "$CURRENT_STEP" "$code" >>"$LOG_PATH"; write_status "failed" 100 "更新失败：${CURRENT_STEP}（退出码 ${code}）"' ERR

: >"$LOG_PATH"
write_status "running" 1 "准备更新"

TMP_DIR="$(mktemp -d)"
RELEASE_DIR="$TMP_DIR/repo"
cleanup() {
  rm -rf "$TMP_DIR"
  if [ -n "${SELF_UPDATE_RUNNER_PATH:-}" ]; then
    rm -f "$SELF_UPDATE_RUNNER_PATH"
  fi
}
trap cleanup EXIT

log_step 4 "检查更新环境"
require_command git
require_command rsync
require_command npm
require_command node
require_command curl
require_command tar

case "$RESTART_MODE" in
  pm2)
    require_command pm2
    ;;
  command)
    if [ -z "$RESTART_COMMAND" ]; then
      fail_step "更新失败：重启方式为 command，但未配置 UPDATE_RESTART_COMMAND"
    fi
    ;;
  none)
    ;;
  *)
    fail_step "更新失败：不支持的重启方式 ${RESTART_MODE}，可选 pm2、command、none"
    ;;
esac

if [ -z "$REPO_URL" ]; then
  fail_step "更新失败：未配置 GitHub 仓库地址"
fi
if [ -z "$BRANCH" ]; then
  fail_step "更新失败：未配置 GitHub 分支"
fi
if [ ! -d "$APP_DIR" ]; then
  fail_step "更新失败：应用目录不存在：${APP_DIR}"
fi
if [ ! -w "$APP_DIR" ]; then
  fail_step "更新失败：当前用户不能写入应用目录：${APP_DIR}"
fi

clone_repo

checkout_target

if [ ! -f "$RELEASE_DIR/package.json" ] || [ ! -f "$RELEASE_DIR/package-lock.json" ]; then
  fail_step "更新失败：GitHub 代码缺少 package.json 或 package-lock.json"
fi

if [ -f "$APP_DIR/.env" ]; then
  cp "$APP_DIR/.env" "$RELEASE_DIR/.env"
fi

cd "$RELEASE_DIR"

# 前端构建工具（Vite、TypeScript）位于 devDependencies；生产环境中的 npm
# 会默认省略它们，导致后续构建阶段出现 "vite: not found"。
run_logged 32 "安装依赖" npm ci --include=dev --no-audit --no-fund
run_logged 42 "记录构建信息" npm run build:info
run_logged 52 "生成 Prisma Client" npm run prisma:generate
log_resources
run_node_logged 62 "构建前端" npm run build:client
log_resources
run_node_logged 70 "构建服务端" npm run build:server
run_logged 78 "同步数据库结构" npm run prisma:migrate

log_step 88 "同步应用文件"
rsync -a --delete \
  --exclude ".git" \
  --exclude ".env" \
  --exclude "storage" \
  --exclude "/output/book-reading-guides/" \
  --exclude "AGENTS.md" \
  "$RELEASE_DIR"/ "$APP_DIR"/ >>"$LOG_PATH" 2>&1

cd "$APP_DIR"

log_step 91 "保存更新分支"
UPDATE_BRANCH="$BRANCH" UPDATE_BRANCH_CONFIG_PATH="$BRANCH_CONFIG_PATH" node --input-type=module <<'NODE'
import fs from "node:fs";
import path from "node:path";
const configPath = process.env.UPDATE_BRANCH_CONFIG_PATH;
const payload = { branch: process.env.UPDATE_BRANCH, updatedAt: new Date().toISOString() };
const tempPath = `${configPath}.${process.pid}.tmp`;
fs.mkdirSync(path.dirname(configPath), { recursive: true });
fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`);
fs.renameSync(tempPath, configPath);
NODE

if [ "$RESTART_MODE" = "none" ]; then
  log_step 100 "更新已同步，等待手动重启"
  write_status "complete" 100 "更新已同步，服务器需要手动重启后生效"
  exit 0
fi

log_step 94 "重启服务"

restart_cmd=(bash)
if command -v setsid >/dev/null 2>&1; then
  restart_cmd=(setsid bash)
fi

UPDATE_RESTART_MODE="$RESTART_MODE" UPDATE_RESTART_COMMAND="$RESTART_COMMAND" UPDATE_PM2_APP="$PM2_APP" UPDATE_STATUS_PATH="$STATUS_PATH" UPDATE_LOG_PATH="$LOG_PATH" nohup "${restart_cmd[@]}" -c '
set +e
sleep 1
if [ "$UPDATE_RESTART_MODE" = "command" ]; then
  printf "[%s] 执行自定义重启命令\n" "$(date -Iseconds)" >>"$UPDATE_LOG_PATH"
  bash -lc "$UPDATE_RESTART_COMMAND" >>"$UPDATE_LOG_PATH" 2>&1
  restart_code=$?
  save_code=0
else
  printf "[%s] 执行 PM2 重启\n" "$(date -Iseconds)" >>"$UPDATE_LOG_PATH"
  pm2 restart "$UPDATE_PM2_APP" --update-env >>"$UPDATE_LOG_PATH" 2>&1
  restart_code=$?
  save_code=0
  if [ "$restart_code" -eq 0 ]; then
    pm2 save >>"$UPDATE_LOG_PATH" 2>&1
    save_code=$?
    if [ "$save_code" -ne 0 ]; then
      printf "[%s] PM2 配置保存失败，服务已重启；下次服务器重启后请手动检查 PM2 配置，退出码 %s\n" "$(date -Iseconds)" "$save_code" >>"$UPDATE_LOG_PATH"
      save_code=0
    fi
  fi
fi

if [ "$restart_code" -eq 0 ]; then
  detail="更新完成"
  state="complete"
  progress="100"
  printf "[%s] 更新完成\n" "$(date -Iseconds)" >>"$UPDATE_LOG_PATH"
else
  detail="重启服务失败，退出码 ${restart_code}"
  code="$restart_code"
  state="failed"
  progress="100"
  printf "[%s] %s\n" "$(date -Iseconds)" "$detail" >>"$UPDATE_LOG_PATH"
fi

UPDATE_STATE="$state" UPDATE_PROGRESS="$progress" UPDATE_DETAIL="$detail" node --input-type=module <<'"'"'NODE'"'"'
import fs from "node:fs";
import path from "node:path";
const payload = {
  state: process.env.UPDATE_STATE,
  progress: Number(process.env.UPDATE_PROGRESS || 0),
  detail: process.env.UPDATE_DETAIL || "",
  updatedAt: new Date().toISOString()
};
const statusPath = process.env.UPDATE_STATUS_PATH;
const tempPath = `${statusPath}.${process.pid}.tmp`;
fs.mkdirSync(path.dirname(statusPath), { recursive: true });
fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`);
fs.renameSync(tempPath, statusPath);
NODE

exit "${code:-0}"
' >/dev/null 2>&1 &

printf '[%s] 已交给独立进程重启服务\n' "$(date -Iseconds)" >>"$LOG_PATH"
