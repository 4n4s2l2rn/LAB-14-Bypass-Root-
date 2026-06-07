/**
 * bypass_all.js — Script tout-en-un (Java + Natif + Anti-Frida)
 * Usage: frida -U -f <package> -l bypass_all.js --no-pause
 *
 * Combine :
 *   - bypass_root_basic.js  (couche Java)
 *   - bypass_native.js      (couche libc)
 *   - anti_frida_detection  (masquer Frida)
 *
 * Pratique pour débuter ; pour un contrôle fin, utilisez les scripts séparés.
 */

// ══════════════════════════════════════════════════════════════════════════════
// CONFIG — ajustez selon l'app cible
// ══════════════════════════════════════════════════════════════════════════════

const CONFIG = {
  // Chemins Java considérés comme suspects
  suspiciousPaths: [
    "/system/bin/su", "/system/xbin/su", "/sbin/su", "/system/su",
    "/data/local/bin/su", "/data/local/xbin/su", "/data/local/su", "/su/bin/su",
    "/system/bin/busybox", "/system/xbin/busybox",
    "/system/app/Superuser.apk", "/system/app/SuperSU.apk",
  ],

  // Chemins natifs considérés comme suspects (libc)
  nativeSuspicious: [
    "/system/bin/su", "/system/xbin/su", "/sbin/su", "/system/su",
    "/system/bin/busybox", "/system/xbin/busybox",
    "/system/app/Superuser.apk", "/system/app/SuperSU.apk",
  ],
  nativePatterns: ["magisk", "/sbin/.magisk", "/debug_ramdisk"],

  // Ports Frida à bloquer
  fridaPorts: [27042, 27043],

  // Noms de threads Frida à masquer
  fridaThreads: ["gum-js-loop", "pool-frida", "frida"],
};

// ══════════════════════════════════════════════════════════════════════════════
// UTILS
// ══════════════════════════════════════════════════════════════════════════════

function lc(s) { try { return ("" + s).toLowerCase(); } catch (_) { return ""; } }

function isSusNative(path) {
  if (!path) return false;
  if (CONFIG.nativeSuspicious.indexOf(path) !== -1) return true;
  for (const p of CONFIG.nativePatterns) { if (path.includes(p)) return true; }
  return false;
}

function readPath(ptr) { try { return ptr.readCString(); } catch (_) { return null; } }

// ══════════════════════════════════════════════════════════════════════════════
// COUCHE JAVA
// ══════════════════════════════════════════════════════════════════════════════

Java.perform(function () {
  console.log("═══════════════════════════════════════");
  console.log("  bypass_all.js — démarrage            ");
  console.log("═══════════════════════════════════════\n");

  // 1) Build.TAGS
  try {
    const Build = Java.use("android.os.Build");
    Object.defineProperty(Build, "TAGS", { get: () => "release-keys" });
    console.log("[+] Build.TAGS        -> release-keys");
  } catch (e) { console.log("[-] Build.TAGS:", e.message); }

  // 2) RootBeer
  try {
    const RB = Java.use("com.scottyab.rootbeer.RootBeer");
    RB.isRooted.implementation = () => { console.log("[+] RootBeer.isRooted -> false"); return false; };
    if (RB.isRootedWithBusyBoxCheck)
      RB.isRootedWithBusyBoxCheck.implementation = () => false;
    if (RB.checkForBinary)
      RB.checkForBinary.implementation = (b) => { console.log("[+] RootBeer.checkForBinary(" + b + ") -> false"); return false; };
  } catch (_) { console.log("[*] RootBeer absent"); }

  // 3) File.exists
  try {
    const File = Java.use("java.io.File");
    File.exists.implementation = function () {
      const p = this.getAbsolutePath();
      if (CONFIG.suspiciousPaths.indexOf(p) !== -1) {
        console.log("[+] File.exists       -> false (" + p + ")");
        return false;
      }
      return this.exists.call(this);
    };
    console.log("[+] File.exists       hook OK");
  } catch (e) { console.log("[-] File.exists:", e.message); }

  // 4) Runtime.exec
  try {
    const Runtime = Java.use("java.lang.Runtime");
    const JStr    = Java.use("java.lang.String");
    const JStrArr = Java.use("[Ljava.lang.String;");

    function susp(cmd) {
      const s = lc(Array.isArray(cmd) ? cmd.join(" ") : cmd);
      return s === "su" || s.startsWith("su ") || s.endsWith("/su") ||
             s.includes(" which su") || s.includes(" busybox");
    }

    function echoCmd()  { return JStr.$new("echo"); }
    function echoArr()  { const a = JStrArr.$new(1); a[0] = echoCmd(); return a; }

    Runtime.exec.overload("java.lang.String").implementation = function (c)     { if (susp(c)) { console.log("[+] Blocked exec:", c); return this.exec(echoCmd()); } return this.exec(c); };
    Runtime.exec.overload("[Ljava.lang.String;").implementation = function (a)  { const js = a ? Array.from(a) : []; if (susp(js)) { console.log("[+] Blocked exec:", js.join(" ")); return this.exec(echoArr()); } return this.exec(a); };
    Runtime.exec.overload("java.lang.String", "[Ljava.lang.String;").implementation = function (c, e) { if (susp(c)) { return this.exec(echoCmd(), e); } return this.exec(c, e); };
    Runtime.exec.overload("[Ljava.lang.String;", "[Ljava.lang.String;").implementation = function (a, e) { const js = a ? Array.from(a) : []; if (susp(js)) { return this.exec(echoArr(), e); } return this.exec(a, e); };

    console.log("[+] Runtime.exec      hooks OK (4 overloads)");
  } catch (e) { console.log("[-] Runtime.exec:", e.message); }

  // 5) System.getenv — masquer FRIDA_*
  try {
    const Sys = Java.use("java.lang.System");
    Sys.getenv.overload("java.lang.String").implementation = function (n) {
      if (n && lc(n).includes("frida")) { console.log("[+] Hidden env:", n); return null; }
      return this.getenv(n);
    };
    console.log("[+] System.getenv     hook OK");
  } catch (e) { console.log("[-] System.getenv:", e.message); }

  // 6) Socket — bloquer ports Frida
  try {
    const Socket = Java.use("java.net.Socket");
    Socket.$init.overload("java.lang.String", "int").implementation = function (h, p) {
      if (CONFIG.fridaPorts.includes(p)) {
        console.log("[+] Blocked socket port:", p);
        throw Java.use("java.net.ConnectException").$new("Connection refused");
      }
      return this.$init(h, p);
    };
    console.log("[+] Socket port-block hook OK");
  } catch (e) { console.log("[-] Socket:", e.message); }

  // 7) Thread.getName — masquer threads Frida
  try {
    const Thread = Java.use("java.lang.Thread");
    Thread.getName.implementation = function () {
      const n = this.getName.call(this);
      if (n && CONFIG.fridaThreads.some(ft => lc(n).includes(ft))) {
        console.log("[+] Hidden thread:", n);
        return "pool-thread";
      }
      return n;
    };
    console.log("[+] Thread.getName    hook OK");
  } catch (e) { console.log("[-] Thread.getName:", e.message); }

  console.log("\n[✓] Couche Java terminée\n");
});

// ══════════════════════════════════════════════════════════════════════════════
// COUCHE NATIVE (libc)
// ══════════════════════════════════════════════════════════════════════════════

function hookNative(funcName, pathArgIndex, nullOnBlock) {
  const addr =
    Module.findExportByName("libc.so", funcName) ||
    Module.findExportByName(null, funcName);
  if (!addr) { console.log("[*] Native introuvable:", funcName); return; }

  Interceptor.attach(addr, {
    onEnter(args) {
      if (pathArgIndex < 0) return;
      const p = readPath(args[pathArgIndex]);
      if (isSusNative(p)) { this._block = true; this._p = p; this._fn = funcName; }
    },
    onLeave(retval) {
      if (this._block) {
        console.log("[+] Blocked native " + this._fn + "(" + this._p + ")");
        retval.replace(nullOnBlock ? ptr(0) : ptr(-1));
      }
    }
  });
  console.log("[+] Native hook:", funcName);
}

hookNative("open",      0, false);
hookNative("openat",    1, false);
hookNative("access",    0, false);
hookNative("faccessat", 1, false);
hookNative("stat",      0, false);
hookNative("lstat",     0, false);
hookNative("fopen",     0, true);   // NULL = échec

console.log("\n[✓] Couche native terminée");
console.log("\n[✓] bypass_all.js PRÊT — bonne analyse !\n");
