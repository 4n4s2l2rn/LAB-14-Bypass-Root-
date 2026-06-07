/**
 * bypass_root_basic.js — Bypass de détection root (couche Java)
 * Usage: frida -U -f <package> -l bypass_root_basic.js --no-pause
 *
 * Ce script neutralise les vecteurs Java les plus courants :
 *   1. android.os.Build.TAGS  → force "release-keys"
 *   2. RootBeer               → isRooted() et variantes → false
 *   3. java.io.File.exists()  → false pour les chemins suspects
 *   4. Runtime.exec()         → bloque su / which / busybox
 *
 * Combinez avec bypass_native.js si l'app utilise aussi du code C/C++.
 */

const suspiciousPaths = [
  "/system/bin/su",
  "/system/xbin/su",
  "/sbin/su",
  "/system/su",
  "/system/app/Superuser.apk",
  "/system/app/SuperSU.apk",
  "/system/bin/busybox",
  "/system/xbin/busybox",
  "/data/local/bin/su",
  "/data/local/xbin/su",
  "/data/local/su",
  "/su/bin/su",
];

function lc(s) {
  try { return ("" + s).toLowerCase(); } catch (_) { return ""; }
}

Java.perform(function () {

  // ─────────────────────────────────────────────────
  // 1) android.os.Build.TAGS → "release-keys"
  // ─────────────────────────────────────────────────
  try {
    const Build = Java.use("android.os.Build");
    Object.defineProperty(Build, "TAGS", {
      get: function () { return "release-keys"; }
    });
    console.log("[+] Build.TAGS  -> release-keys");
  } catch (e) {
    console.log("[-] Build.TAGS hook failed:", e);
  }

  // ─────────────────────────────────────────────────
  // 2) RootBeer (si présent dans l'APK)
  // ─────────────────────────────────────────────────
  try {
    const RB = Java.use("com.scottyab.rootbeer.RootBeer");

    RB.isRooted.implementation = function () {
      console.log("[+] RootBeer.isRooted -> false");
      return false;
    };

    if (RB.isRootedWithBusyBoxCheck) {
      RB.isRootedWithBusyBoxCheck.implementation = function () {
        console.log("[+] RootBeer.isRootedWithBusyBoxCheck -> false");
        return false;
      };
    }

    if (RB.checkForBinary) {
      RB.checkForBinary.implementation = function (bin) {
        console.log("[+] RootBeer.checkForBinary(" + bin + ") -> false");
        return false;
      };
    }
  } catch (e) {
    console.log("[*] RootBeer non présent (ou déjà obfusqué)");
  }

  // ─────────────────────────────────────────────────
  // 3) java.io.File.exists() → false pour chemins suspects
  // ─────────────────────────────────────────────────
  try {
    const File = Java.use("java.io.File");

    File.exists.implementation = function () {
      const p = this.getAbsolutePath();
      if (suspiciousPaths.indexOf(p) !== -1) {
        console.log("[+] File.exists bypass:", p, "-> false");
        return false;
      }
      return this.exists.call(this);
    };

    console.log("[+] File.exists hook installé");
  } catch (e) {
    console.log("[-] File.exists hook failed:", e);
  }

  // ─────────────────────────────────────────────────
  // 4) Runtime.exec() → bloquer su / which / busybox
  // ─────────────────────────────────────────────────
  try {
    const Runtime    = Java.use("java.lang.Runtime");
    const JString    = Java.use("java.lang.String");
    const StringArray = Java.use("[Ljava.lang.String;");

    function suspicious(cmd) {
      const s = lc(Array.isArray(cmd) ? cmd.join(" ") : cmd);
      return (
        s.startsWith("su") ||
        s.includes(" which su") ||
        s.includes(" busybox") ||
        s.includes(" su ") ||
        s === "su" ||
        s.endsWith("/su")
      );
    }

    // exec(String)
    Runtime.exec.overload("java.lang.String").implementation = function (cmd) {
      if (suspicious(cmd)) {
        console.log("[+] Blocked Runtime.exec(String):", cmd);
        return this.exec(JString.$new("echo"));
      }
      return this.exec(cmd);
    };

    // exec(String[])
    Runtime.exec.overload("[Ljava.lang.String;").implementation = function (arr) {
      const js = arr ? Array.from(arr) : [];
      if (suspicious(js)) {
        console.log("[+] Blocked Runtime.exec(String[]):", js.join(" "));
        const repl = StringArray.$new(1);
        repl[0] = JString.$new("echo");
        return this.exec(repl);
      }
      return this.exec(arr);
    };

    // exec(String, String[]) — avec envp
    Runtime.exec.overload("java.lang.String", "[Ljava.lang.String;").implementation = function (cmd, env) {
      if (suspicious(cmd)) {
        console.log("[+] Blocked Runtime.exec(String,env):", cmd);
        return this.exec(JString.$new("echo"), env);
      }
      return this.exec(cmd, env);
    };

    // exec(String[], String[]) — avec envp
    Runtime.exec.overload("[Ljava.lang.String;", "[Ljava.lang.String;").implementation = function (arr, env) {
      const js = arr ? Array.from(arr) : [];
      if (suspicious(js)) {
        console.log("[+] Blocked Runtime.exec(String[],env):", js.join(" "));
        const repl = StringArray.$new(1);
        repl[0] = JString.$new("echo");
        return this.exec(repl, env);
      }
      return this.exec(arr, env);
    };

    console.log("[+] Runtime.exec hooks installés (4 overloads)");
  } catch (e) {
    console.log("[-] Runtime.exec hooks failed:", e);
  }

  // ─────────────────────────────────────────────────
  // 5) ProcessBuilder (parfois utilisé à la place de Runtime.exec)
  // ─────────────────────────────────────────────────
  try {
    const ProcessBuilder = Java.use("java.lang.ProcessBuilder");

    ProcessBuilder.start.implementation = function () {
      const cmd = this.command().toArray().join(" ");
      if (lc(cmd).includes("su") || lc(cmd).includes("busybox")) {
        console.log("[+] Blocked ProcessBuilder.start:", cmd);
        throw Java.use("java.io.IOException").$new("Permission denied");
      }
      return this.start();
    };

    console.log("[+] ProcessBuilder.start hook installé");
  } catch (e) {
    console.log("[*] ProcessBuilder hook failed (non critique):", e);
  }

  console.log("\n[✓] bypass_root_basic.js — tous les hooks Java installés\n");
});
