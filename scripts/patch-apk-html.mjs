#!/usr/bin/env node
// বাংলা মোশন APK patch — original HTML -> www/index.html
// মূল ফাইল কখনো বদলায় না: স্ক্রিপ্ট শুধু পড়ে, প্যাচ করা কপি www/-এ লেখে।
// দুটো বদলই idempotent — সোর্সে আগেই থাকলে আবার বসায় না, error-ও দেয় না।
// (ওয়েবের আসল ফাইলে এখন শিম আছে, তাই গার্ড দিয়ে থামলে বিল্ড ফেইল করে।)
//   [1] claude শিম — মূল <script>-এর আগে (না হলে APK-তে স্ক্রিপ্ট মরে যায়)
//   [2] Export — Capacitor Filesystem+Share; না থাকলে আগের claude downloads
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');

// সোর্স খোঁজার ক্রম:
//   1. লোকাল workspace: <project>/../user/files/bm2_0_o90v.html
//   2. রেপো (GitHub checkout): <project>/index.html — ওয়েবের আসল ফাইল, রেপো রুটে
const candidates = [
  resolve(projectRoot, '..', 'user', 'files', 'bm2_0_o90v.html'),
  resolve(projectRoot, 'index.html'),
];
const src = candidates.find((p) => existsSync(p));
if (!src) {
  console.error('ERROR: আসল HTML পাওয়া যায়নি। খুঁজেছি:');
  candidates.forEach((p) => console.error('  - ' + p));
  process.exit(1);
}

let html = readFileSync(src, 'utf8');
const origLen = html.length;

// ---------- [1] claude শিম ----------
const SHIM =
  '<script>\n' +
  '// [APK] Claude শিম — Claude-এর বাইরে (APK-তে) window.claude নেই; শিম না থাকলে\n' +
  "// পেজের claude.use('dictation') লাইনে পুরো স্ক্রিপ্ট মরে যায়। শিম থাকলে\n" +
  '// dictation বাদ যায়, Claude-ভেতরের JSON ফলব্যাক বাদ যায়, Export ফলব্যাক শাখায় যায়।\n' +
  'window.claude = window.claude || { use: async function(){ return null; } };\n' +
  '</script>\n';

// শিম আগেই থাকলে (ওয়েবের আসল ফাইলে এখন শিম আছে) আবার বসাই না — শুধু এড়িয়ে যাই।
if (html.includes('window.claude = window.claude')) {
  console.log('  [1] claude shim — সোর্সে আগেই আছে, আবার বসানো হলো না');
} else {
  const mainScript = '<script>\nconst BASE=';
  const at = html.indexOf(mainScript);
  if (at < 0) {
    console.error('ERROR: মূল <script> + const BASE= খুঁজে পাইনি — সোর্স বদলে গেছে?');
    process.exit(1);
  }
  html = html.slice(0, at) + SHIM + html.slice(at);
  console.log('  [1] claude shim — মূল <script>-এর আগে বসেছে');
}

// ---------- [2] Export: Capacitor Filesystem + Share ----------
// dl.save({filename, data}) সিগনেচার একই থাকে, তাই rec.onstop-এর পুরনো কল অপরিবর্তিত চলে।
const NEW_DL =
  'const dl=await (async()=>{' +
  'const C=window.Capacitor;' +
  'if(C&&C.Plugins&&C.Plugins.Filesystem&&C.Plugins.Share){' +
  'return{save:async({filename,data})=>' +
  '{const b64=await new Promise((res,rej)=>{' +
  'const r=new FileReader();' +
  "r.onload=()=>res(String(r.result).split(',')[1]);" +
  'r.onerror=rej;r.readAsDataURL(data)});' +
  "const w=await C.Plugins.Filesystem.writeFile({path:filename,data:b64,directory:'CACHE'});" +
  "await C.Plugins.Share.share({title:filename,url:w.uri,dialogTitle:'ভিডিও সেভ/শেয়ার করুন'})}};" +
  '}' +
  "return window.claude?await window.claude.use('downloads'):null" +
  '})();';
const OLD_DL = "const dl=await claude.use('downloads');";
const count = html.split(OLD_DL).length - 1;
if (count === 1) {
  html = html.replace(OLD_DL, NEW_DL);
  console.log('  [2] export — Capacitor Filesystem+Share শাখা বসেছে (ফলব্যাক: claude downloads)');
} else if (html.includes('C.Plugins.Filesystem')) {
  // Capacitor শাখা আগেই বসানো আছে — আবার বসাই না।
  console.log('  [2] export — Capacitor শাখা সোর্সে আগেই আছে, আবার বসানো হলো না');
} else {
  console.error(`ERROR: downloads লাইন ${count} বার পেলাম, ১ বার থাকার কথা — সোর্স বদলে গেছে?`);
  process.exit(1);
}

// ---------- লেখা ----------
const outDir = resolve(projectRoot, 'www');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, 'index.html');
writeFileSync(out, html, 'utf8');
console.log(`patched: ${src}`);
console.log(`     -> ${out} (${origLen} -> ${html.length} bytes)`);
