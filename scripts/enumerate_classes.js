/**
 * enumerate_classes.js — Trouver des classes cachées / obfusquées
 * Usage: frida -U -f <package> -l enumerate_classes.js --no-pause
 *
 * Modifiez FILTER pour cibler les noms qui vous intéressent.
 * Exemples utiles:
 *   "root"    → classes de détection root
 *   "ssl"     → pinning TLS
 *   "tamper"  → détection de tampering
 *   "emulat"  → détection d'émulateur
 *   "debug"   → anti-debug
 */

const FILTER = ["root", "rootbeer", "jailbreak", "superuser", "su", "busybox", "magisk"];

Java.perform(function () {
  console.log("[*] Enumération des classes chargées (filtre: " + FILTER.join(", ") + ") ...\n");

  const found = [];

  Java.enumerateLoadedClasses({
    onMatch: function (name) {
      const lower = name.toLowerCase();
      for (const kw of FILTER) {
        if (lower.includes(kw)) {
          found.push(name);
          console.log("[+] " + name);
          break;
        }
      }
    },
    onComplete: function () {
      console.log("\n[✓] Terminé — " + found.length + " classe(s) trouvée(s)");
    }
  });
});
