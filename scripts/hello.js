/**
 * hello.js — Test d'injection Frida (sanity check)
 * Usage: frida -U -f <package> -l hello.js --no-pause
 *
 * Si vous voyez "[+] Script injecté: Java.perform OK" dans le terminal,
 * Frida est correctement configuré et prêt pour les vrais hooks.
 */

Java.perform(function () {
  console.log("[+] Script injecté: Java.perform OK");
  console.log("[+] Package cible: " + Java.use("android.app.ActivityThread").currentApplication().getApplicationContext().getPackageName());
});
