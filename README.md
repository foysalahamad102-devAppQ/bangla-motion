# বাংলা মোশন — Android APK (Capacitor)

এক ফাইলের "বাংলা মোশন" HTML টুলকে Android অ্যাপ বানানোর wrapper।
GitHub Actions-এ **debug APK** বানায় — কোনো keystore, signing বা secret লাগে না।

## আসল ফাইল কোথায়

**একটাই সত্যের উৎস (single source of truth): রেপো রুটের `index.html`।**
এই wrapper-এ HTML-এর কোনো কপি হাতে এডিট করবেন না।

- `www/index.html` — `node scripts/patch-apk-html.mjs` চালালে তৈরি হয়।
  `.gitignore`-এ আছে, রেপোতে যায় না।
- `android/` — `npx cap add android` CI-তেই বানায়। রেপোতে যায় না।

## APK-র জন্য দুটো প্যাচ (patch স্ক্রিপ্ট করে)

**১. Claude শিম** — মূল `<script>`-এর ঠিক আগে বসে:

```js
window.claude = window.claude || { use: async function(){ return null; } };
```

শিম না থাকলে পেজের `claude.use('dictation')` লাইনে পুরো স্ক্রিপ্ট মরে যায়
(ReferenceError) — ট্যাব, অ্যানিমেশন লুপ, JSON বানানোর বোতাম কিছুই চলে না।
শিম থাকলে dictation বাদ যায়, Claude-ভেতরের JSON ফলব্যাক বাদ যায়,
Export ফলব্যাক শাখায় যায়। আসল `window.claude` থাকলে (Claude-এর ভেতরে)
শিম কিছু বদলায় না।

**২. Export — Capacitor Filesystem + Share।** মূল লাইন:

```js
const dl = await claude.use('downloads');
```

APK-তে এর বদলে চলে (আশেপাশের কোড অপরিবর্তিত):

```js
const dl = await (async()=>{
  const C = window.Capacitor;
  if (C && C.Plugins && C.Plugins.Filesystem && C.Plugins.Share) {
    return { save: async ({filename, data}) => {
      const b64 = await new Promise((res, rej)=>{
        const r = new FileReader();
        r.onload = ()=>res(String(r.result).split(',')[1]);
        r.onerror = rej; r.readAsDataURL(data);
      });
      const w = await C.Plugins.Filesystem.writeFile({path: filename, data: b64, directory: 'CACHE'});
      await C.Plugins.Share.share({title: filename, url: w.uri, dialogTitle: 'ভিডিও সেভ/শেয়ার করুন'});
    }};
  }
  return window.claude ? await window.claude.use('downloads') : null;
})();
```

`dl.save({filename, data})` সিগনেচার আগের মতোই, তাই `rec.onstop`-এর
পুরনো কল একটুও বদলাতে হয়নি। WebM ফাইল Cache-এ লেখা হয়, তারপর শেয়ার
শিট খোলে — সেখান থেকে ফোনে সেভ/শেয়ার করা যায়।

## APK-তে কী চলবে, কী চলবে না

- চলবে: JSON paste, নমুনা ভিডিও, প্রিভিউ/Play, Edit, Look, Stock,
  প্রজেক্ট সেভ, অডিও ফাইলের থামা দেখে scene মেলানো, মাইক রেকর্ডিং,
  provider-এর key দিয়ে JSON বানানো, Export (শেয়ার শিট দিয়ে সেভ)।
- চলবে না: গলা রেকর্ড করলে লেখা নিজে টাইপ হওয়া (dictation),
  Claude-ভেতরের JSON ফলব্যাক — দুটোই Claude-এর ভেতরের সিস্টেম।

## বিল্ড কীভাবে হয়

1. Push to `main` (বা Actions-এ **Run workflow** চাপুন)।
2. `node scripts/patch-apk-html.mjs` → `www/index.html` তৈরি।
3. `npx cap add android` → নেটিভ প্রজেক্ট; `npx cap sync android`।
4. `RECORD_AUDIO` permission manifest-এ বসানো হয় (প্রত্যেক বিল্ডে,
   কারণ `cap add` নতুন manifest বানায়; থাকলে আর বসায় না)।
5. `./gradlew assembleDebug` → `app-debug.apk` artifact
   **bangla-motion-debug-apk** নামে আপলোড হয়।

## ফোনে ইনস্টল

APK ডাউনলোড করে খুলুন → "অজানা অ্যাপ ইনস্টল"-এর অনুমতি দিন → ইনস্টল।
Debug APK — Play Store সাইনিং নেই, এটাই স্বাভাবিক।

## লোকাল যাচাই (এই মেশিনে করা হয়েছে)

- `npm install` ✓ (Capacitor 9.1.1, Filesystem 9.0.0, Share 9.0.2)
- `node scripts/patch-apk-html.mjs` ✓ — diff-এ শুধু দুটো বদল
  (শিম + Export লাইন), বাকি ফাইল বাইট-একই; দুটো `<script>` ব্লকই
  `node --check`-এ পাস।
- `npx cap add android` + `npx cap sync android` ✓ — Android SDK ছাড়াই
  চলে; ২টা প্লাগইন ধরা পড়ে; `android/app/src/main/assets/public/index.html`-এ
  প্যাচ করা কোড আছে; অ্যাপের নাম "বাংলা মোশন"।
- Gradle বিল্ড লোকালে করা হয়নি (SDK নেই) — সেটা Actions-এর কাজ।
