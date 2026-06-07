/**
 * anti_frida_detection.js — Masquer la présence de Frida
 * Usage: frida -U -f <package> -l anti_frida_detection.js --no-pause
 *
 * Certaines apps détectent Frida par :
 *   1. Variables d'environnement (FRIDA_*)
 *   2. Ports ouverts (27042 / 27043)
 *   3. Fichiers /proc/self/maps contenant "frida"
 *   4. Threads nommés "gum-js-loop" / "pool-frida"
 *   5. Inspection de /proc/<pid>/fd
 *
 * Ce script traite les cas Java les plus courants.
 * Pour une protection profonde, combinez avec un module anti-detect natif.
 */

Java.perform(function () {

  // ─────────────────────────────────────────────────
  // 1) System.getenv() → masquer les variables FRIDA_*
  // ─────────────────────────────────────────────────
  try {
    const Sys = Java.use("java.lang.System");

    Sys.getenv.overload("java.lang.String").implementation = function (name) {
      if (name && name.toLowerCase().includes("frida")) {
        console.log("[+] Hidden env var:", name);
        return null;
      }
      return this.getenv(name);
    };

    console.log("[+] System.getenv hook installé");
  } catch (e) {
    console.log("[-] System.getenv hook failed:", e);
  }

  // ─────────────────────────────────────────────────
  // 2) InetAddress / Socket — bloquer les scans de ports 27042/27043
  // ─────────────────────────────────────────────────
  try {
    const Socket = Java.use("java.net.Socket");

    Socket.$init.overload("java.lang.String", "int").implementation = function (host, port) {
      if (port === 27042 || port === 27043) {
        console.log("[+] Blocked socket to Frida port:", port);
        throw Java.use("java.net.ConnectException").$new("Connection refused");
      }
      return this.$init(host, port);
    };

    console.log("[+] Socket port-block hook installé (27042/27043)");
  } catch (e) {
    console.log("[-] Socket hook failed:", e);
  }

  // ─────────────────────────────────────────────────
  // 3) Thread.getName() → masquer les threads Frida
  // ─────────────────────────────────────────────────
  try {
    const Thread = Java.use("java.lang.Thread");
    const FRIDA_THREADS = ["gum-js-loop", "pool-frida", "frida"];

    Thread.getName.implementation = function () {
      const name = this.getName.call(this);
      for (const ft of FRIDA_THREADS) {
        if (name && name.toLowerCase().includes(ft)) {
          console.log("[+] Hidden thread name:", name);
          return "pool-thread";
        }
      }
      return name;
    };

    console.log("[+] Thread.getName hook installé");
  } catch (e) {
    console.log("[-] Thread.getName hook failed:", e);
  }

  // ─────────────────────────────────────────────────
  // 4) BufferedReader (lecture de /proc/self/maps)
  //    → filtrer les lignes contenant "frida"
  // ─────────────────────────────────────────────────
  try {
    const BufferedReader = Java.use("java.io.BufferedReader");

    BufferedReader.readLine.implementation = function () {
      const line = this.readLine.call(this);
      if (line && line.toLowerCase().includes("frida")) {
        console.log("[+] Filtered /proc/maps line:", line);
        return this.readLine.call(this); // sauter la ligne
      }
      return line;
    };

    console.log("[+] BufferedReader.readLine hook installé");
  } catch (e) {
    console.log("[-] BufferedReader hook failed:", e);
  }

  console.log("\n[✓] anti_frida_detection.js — hooks installés\n");
});
