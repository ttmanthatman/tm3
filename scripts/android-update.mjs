#!/usr/bin/env node
/**
 * android-update.mjs —「畅聊吧」APK 自动升级清单工具（开发/运维侧）。
 *
 * 仅依赖 node: 内置模块（crypto/fs/path）；零第三方依赖、零联网。
 *
 * 子命令：
 *   keygen --out <privPemPath>
 *       生成 RSA-2048 开发密钥对。输出：
 *       - base64(DER SPKI) 公钥 —— 即构建注入的 UPDATE_KEY 环境变量值；
 *       - PKCS#8 PEM 私钥：--out 指定时写入文件（chmod 600），禁止覆盖已有文件。
 *   canon <manifest.json>
 *       打印「剔除顶层 sig 字段后」的规范化字节（调试契约用）。
 *   sign <manifest.json> --key <私钥PEM> [--out <signed.json>]
 *       规范化（剔除 sig、键字典序、紧凑无空白、UTF-8）→ RSA-SHA256 签名 →
 *       输出带顶层 sig 字段的 JSON（sig 附加在末尾；--out 缺省打印到 stdout）。
 *   verify <signed-manifest.json> --pub <base64 SPKI>
 *       验签。成功打印 VERIFY OK（exit 0）；失败打印原因（exit 1）。
 *
 * 规范化契约（与 android/app/src/main/java/us/xiaogushi/liao/update/UpdateJson.java
 * 逐字节一致，任何修改必须两端同步）：
 *   - 签名输入 = 剔除顶层 sig 字段后的清单的规范化字节；
 *   - 对象键按 UTF-16 码元字典序排序（Java String.compareTo 自然序 == JS 默认 sort）；
 *     重复键后者覆盖前者（JSON.parse 与 Java 解析器一致）；
 *   - 紧凑无空白；UTF-8 编码；
 *   - 字符串转义：仅 \" \\ 与 U+0000..U+001F（\b \f \n \r \t 短转义，其余 \u00xx
 *     小写十六进制）；非 ASCII 原样；孤立代理字符转义为 \udxxx（等价于 ES2019
 *     well-formed JSON.stringify）；
 *   - 数字：清单中必须为十进制整数字面量（本脚本预先扫描 token，拒绝小数/指数，
 *     与 Java 端在 token 层一致）；值域 |n| ≤ 2^53-1（JS 安全整数；Java 端超 long
 *     范围拒绝，超 safe-range 区间 Java 可接受而本脚本拒绝，方向 fail-closed）。
 *
 * 安全纪律：本脚本绝不读取 Android 应用签名密钥（.jks/.keystore/.bks/.p12/.pfx
 * 等路径一律拒绝；读取 --key 内容时再校验 JKS 二进制魔数）。
 */

import {
  createSign,
  createPublicKey,
  createVerify,
  generateKeyPairSync,
} from 'node:crypto';
import {
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename } from 'node:path';

// ---------------------------------------------------------------- 工具

function fail(message) {
  console.error('ERROR: ' + message);
  process.exit(2);
}

const FORBIDDEN_KEY_EXT = /\.(jks|keystore|bks|p12|pfx|pkcs12)$/i;

/** 拒绝任何疑似 Android 应用签名密钥的路径（.jks/.keystore 等）。 */
function assertNotKeystorePath(path, label) {
  if (FORBIDDEN_KEY_EXT.test(basename(String(path)))) {
    fail(`${label} 指向应用签名密钥（${basename(String(path))}），本脚本禁止读取。\n`
      + '本脚本只允许使用专用更新清单密钥（PKCS#8 PEM），与应用签名密钥必须隔离。');
  }
}

/** 拒绝 JKS 二进制魔数（FE ED FE ED）。 */
function assertNotJksMagic(buffer, path) {
  if (buffer.length >= 4 && buffer[0] === 0xfe && buffer[1] === 0xfe
    && buffer[2] === 0xed && buffer[3] === 0xed) {
    fail(`${path} 是 JKS keystore 二进制，本脚本禁止读取。`);
  }
}

function readTextFile(path, label) {
  assertNotKeystorePath(path, label);
  let buf;
  try {
    buf = readFileSync(path);
  } catch (e) {
    fail(`无法读取${label} ${path}：${e.message}`);
  }
  assertNotJksMagic(buf, path);
  return buf.toString('utf8');
}

/** 剥离 UTF-8 BOM（与 Java 端 UpdateJson.parse 一致）。 */
function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function parseArgs(argv, positionalCount) {
  const cmd = argv[0];
  const opts = { _: [] };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out' || a === '--key' || a === '--pub') {
      const v = argv[++i];
      if (v === undefined) fail(`缺少 ${a} 的值`);
      opts[a.slice(2)] = v;
    } else if (a === '--help' || a === '-h') {
      opts.help = true;
    } else if (a.startsWith('--')) {
      fail(`未知选项 ${a}`);
    } else {
      opts._.push(a);
    }
  }
  if (opts._.length !== positionalCount) {
    fail(`用法：node scripts/android-update.mjs ${USAGE[cmd] || cmd}`);
  }
  return opts;
}

const USAGE = {
  keygen: 'keygen --out <privPemPath>',
  canon: 'canon <manifest.json>',
  sign: 'sign <manifest.json> --key <私钥PEM> [--out <signed.json>]',
  verify: 'verify <signed-manifest.json> --pub <base64SPKI>',
};

// ---------------------------------------------------------------- 规范化（契约核心，与 Java 端逐字节一致）

const MAX_SAFE = 9007199254740991n; // 2^53 - 1

/**
 * 预扫描 JSON 文本中的数字 token：拒绝带小数/指数的 token。
 * （Java 端 UpdateJson 在规范化阶段同样拒绝，两端口径一致。）
 * 字符串内容按转义规则跳过，不影响扫描。
 */
function assertIntegerNumberTokens(text) {
  let inString = false;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (inString) {
      if (c === '\\') {
        i += 2; // 跳过转义对（含 \" \\ \uXXXX 的前两位；uXXX 继续逐字符走）
        continue;
      }
      if (c === '"') inString = false;
      i += 1;
      continue;
    }
    if (c === '"') {
      inString = true;
      i += 1;
      continue;
    }
    if (c === '-' || (c >= '0' && c <= '9')) {
      let j = i + (c === '-' ? 1 : 0);
      while (j < text.length && text[j] >= '0' && text[j] <= '9') j += 1;
      if (j < text.length && (text[j] === '.' || text[j] === 'e' || text[j] === 'E')) {
        fail(`清单含小数/指数数字（契约要求十进制整数字面量）：${text.slice(i, Math.min(j + 4, text.length))}…`);
      }
      i = j;
      continue;
    }
    i += 1;
  }
}

function canonicalizeString(s) {
  let out = '"';
  for (const ch of s) { // 按码点迭代；孤立代理自成一项
    const cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) {
      out += `\\u${cp.toString(16).padStart(4, '0')}`; // 孤立代理，小写
      continue;
    }
    switch (ch) {
      case '"': out += '\\"'; break;
      case '\\': out += '\\\\'; break;
      case '\b': out += '\\b'; break;
      case '\f': out += '\\f'; break;
      case '\n': out += '\\n'; break;
      case '\r': out += '\\r'; break;
      case '\t': out += '\\t'; break;
      default:
        if (cp < 0x20) out += `\\u${cp.toString(16).padStart(4, '0')}`;
        else out += ch;
    }
  }
  return `${out}"`;
}

function canonicalize(value) {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'string') return canonicalizeString(value);
  if (t === 'boolean') return value ? 'true' : 'false';
  if (t === 'number') {
    if (!Number.isFinite(value)) fail(`清单含非有限数字：${value}`);
    if (!Number.isInteger(value)) fail(`清单含小数数字（契约要求整数）：${value}`);
    if (Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      fail(`清单整数超出安全范围（|n| ≤ 2^53-1）：${value}`);
    }
    return String(value); // 含 -0 → "0"，与 Java 端 parseLong("-0")=0 一致
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (t === 'object') {
    const keys = Object.keys(value).sort(); // UTF-16 码元字典序 == Java String 自然序
    return `{${keys.map((k) => `${canonicalizeString(k)}:${canonicalize(value[k])}`).join(',')}}`;
  }
  fail(`不支持的值类型：${t}`);
}

function canonicalBytesOfManifestText(text) {
  const clean = stripBom(text); // 与 Java 一致：剥 BOM
  assertIntegerNumberTokens(clean);
  let obj;
  try {
    obj = JSON.parse(clean);
  } catch (e) {
    fail(`清单不是合法 JSON：${e.message}`);
  }
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    fail('清单必须是 JSON 对象');
  }
  const { sig, ...rest } = obj; // 剔除顶层 sig（Java 端 UpdateManifest.canonicalWithoutSig 同义）
  return Buffer.from(canonicalize(rest), 'utf8');
}

// ---------------------------------------------------------------- 子命令

function cmdKeygen(opts) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const pubB64 = publicKey.toString('base64');
  if (!opts.out) fail('请使用 --out 指定仓库外的新私钥文件');
  assertNotKeystorePath(opts.out, '--out');
  writeFileSync(opts.out, privateKey, { mode: 0o600, flag: 'wx' });
  console.log('私钥已保存');
  console.log('');
  console.log('UPDATE_KEY（base64 SPKI 公钥，构建时注入环境变量 UPDATE_KEY）：');
  console.log(pubB64);
}

function cmdCanon(opts) {
  const text = readTextFile(opts._[0], '清单文件');
  process.stdout.write(canonicalBytesOfManifestText(text));
}

function cmdSign(opts) {
  const keyPath = opts.key;
  if (!keyPath) fail(`用法：node scripts/android-update.mjs ${USAGE.sign}`);
  assertNotKeystorePath(keyPath, '--key');
  const manifestText = readTextFile(opts._[0], '清单文件');
  const keyPem = readTextFile(keyPath, '私钥文件');
  if (!keyPem.includes('PRIVATE KEY')) {
    fail('私钥文件不是 PEM PRIVATE KEY（需要 PKCS#8，keygen 产物）');
  }
  const canonical = canonicalBytesOfManifestText(manifestText);
  let signature;
  try {
    signature = createSign('RSA-SHA256').update(canonical).sign(keyPem, 'base64');
  } catch (e) {
    fail(`签名失败：${e.message}`);
  }
  const obj = JSON.parse(stripBom(manifestText));
  delete obj.sig;
  obj.sig = signature; // sig 附加在末尾（键序不影响验签，规范化时会排序并剔除）
  const signed = JSON.stringify(obj, null, 2) + '\n';
  if (opts.out) {
    assertNotKeystorePath(opts.out, '--out');
    writeFileSync(opts.out, signed);
    console.log('已签名清单写入：' + opts.out);
    console.log('sig = ' + signature);
  } else {
    process.stdout.write(signed);
  }
}

function cmdVerify(opts) {
  const pubB64 = opts.pub;
  if (!pubB64) fail(`用法：node scripts/android-update.mjs ${USAGE.verify}`);
  const text = readTextFile(opts._[0], '清单文件');
  const canonical = canonicalBytesOfManifestText(text);
  const obj = JSON.parse(stripBom(text));
  if (typeof obj.sig !== 'string' || obj.sig.length === 0) fail('清单缺少 sig 字段');
  let key;
  try {
    key = createPublicKey({ key: Buffer.from(pubB64, 'base64'), format: 'der', type: 'spki' });
  } catch (e) {
    fail(`公钥（--pub）无法解析为 RSA SPKI：${e.message}`);
  }
  let ok = false;
  try {
    ok = createVerify('RSA-SHA256').update(canonical).verify(key, obj.sig, 'base64');
  } catch (e) {
    ok = false;
  }
  if (ok) {
    console.log('VERIFY OK —— 签名与清单内容匹配');
    process.exit(0);
  }
  console.error('VERIFY FAIL —— 签名不匹配或清单被篡改');
  process.exit(1);
}

// ---------------------------------------------------------------- 入口

const cmd = process.argv[2];
const handlers = { keygen: cmdKeygen, canon: cmdCanon, sign: cmdSign, verify: cmdVerify };

if (cmd === '--help' || cmd === '-h' || cmd === undefined) {
  console.log('用法：node scripts/android-update.mjs <子命令>\n'
    + Object.entries(USAGE).map(([k, v]) => `  ${k.padEnd(7)} ${v}`).join('\n'));
  process.exit(cmd === undefined ? 2 : 0);
}
const handler = handlers[cmd];
if (!handler) fail(`未知子命令 ${cmd}。可用：${Object.keys(USAGE).join(' / ')}`);

const positionalCount = cmd === 'keygen' ? 0 : 1;
const opts = parseArgs(process.argv.slice(2), positionalCount);
handler(opts);
