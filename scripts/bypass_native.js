/**
 * bypass_native.js — Bypass de détection root (couche native / libc)
 * Usage: frida -U -f <package> -l bypass_root_basic.js -l bypass_native.js --no-pause
 *
 * Bloque les appels libc qui cherchent des binaires/fichiers suspects :
 *   open, openat, access, stat, lstat, fopen, readlink
 *
 * Astuce: avant d'éditer SUS, lancez frida-trace pour voir les chemins réels :
 *   frida-trace -U -i open -i access -i stat -i openat -i fopen -i readlink <package>
 */

const SUS_PATHS = [
  "/system/bin/su",
  "/system/xbin/su",
  "/sbin/su",
  "/system/su",
  "/data/local/bin/su",
  "/data/local/xbin/su",
  "/data/local/su",
  "/su/bin/su",
  "/system/bin/busybox",
  "/system/xbin/busybox",
  "/system/app/Superuser.apk",
  "/system/app/SuperSU.apk",
  "/system/etc/init.d",        // souvent testé
  "/system/bin/.ext/.su",
  "/system/usr/we-need-root",
  "/cache/recovery",           // traces recovery
];

const SUS_PATTERNS = [
  "/proc/mounts",              // lecture pour détecter des FS suspects
  "/proc/self/mounts",
  "magisk",                    // Magisk lui-même
  "/sbin/.magisk",
  "/debug_ramdisk",
];

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function readPath(ptr) {
  try { return ptr.readCString(); } catch (_) { return null; }
}

function isSuspicious(path) {
  if (!path) return false;
  if (SUS_PATHS.indexOf(path) !== -1) return true;
  for (const pat of SUS_PATTERNS) {
    if (path.includes(pat)) return true;
  }
  return false;
}

function hookLibc(funcName, pathArgIndex) {
  const addr =
    Module.findExportByName("libc.so", funcName) ||
    Module.findExportByName(null, funcName);

  if (!addr) {
    console.log("[*] Export introuvable:", funcName);
    return;
  }

  Interceptor.attach(addr, {
    onEnter(args) {
      if (pathArgIndex < 0) return;
      const path = readPath(args[pathArgIndex]);
      if (isSuspicious(path)) {
        this._block = true;
        this._path  = path;
        this._func  = funcName;
      }
    },
    onLeave(retval) {
      if (this._block) {
        console.log("[+] Blocked " + this._func + "(" + this._path + ") -> -1");
        retval.replace(ptr(-1));   // simule ENOENT / échec
      }
    }
  });

  console.log("[+] Hooked libc:" + funcName);
}

// ─────────────────────────────────────────────────────────────────────────────
// Hooks principaux
// ─────────────────────────────────────────────────────────────────────────────

hookLibc("open",    0);   // open(path, flags, ...)
hookLibc("openat",  1);   // openat(dirfd, path, flags, ...)
hookLibc("access",  0);   // access(path, mode)
hookLibc("faccessat", 1); // faccessat(dirfd, path, mode, flags)
hookLibc("stat",    0);   // stat(path, buf)
hookLibc("lstat",   0);   // lstat(path, buf)
hookLibc("fstatat", 1);   // fstatat(dirfd, path, buf, flags)

// ─────────────────────────────────────────────────────────────────────────────
// fopen (stdio) — retourne NULL au lieu de -1
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  const addr =
    Module.findExportByName("libc.so", "fopen") ||
    Module.findExportByName(null, "fopen");

  if (!addr) { console.log("[*] fopen non trouvé"); return; }

  Interceptor.attach(addr, {
    onEnter(args) {
      const path = readPath(args[0]);
      if (isSuspicious(path)) {
        this._block = true;
        this._path  = path;
      }
    },
    onLeave(retval) {
      if (this._block) {
        console.log("[+] Blocked fopen(" + this._path + ") -> NULL");
        retval.replace(ptr(0));   // NULL = échec fopen
      }
    }
  });

  console.log("[+] Hooked libc:fopen");
})();

// ─────────────────────────────────────────────────────────────────────────────
// readlink — certaines apps suivent /proc/self/exe ou /proc/<pid>/exe
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  const addr =
    Module.findExportByName("libc.so", "readlink") ||
    Module.findExportByName(null, "readlink");

  if (!addr) { console.log("[*] readlink non trouvé"); return; }

  Interceptor.attach(addr, {
    onEnter(args) {
      const path = readPath(args[0]);
      if (isSuspicious(path)) {
        this._block = true;
        this._path  = path;
        this._buf   = args[1];
      }
    },
    onLeave(retval) {
      if (this._block) {
        console.log("[+] Blocked readlink(" + this._path + ") -> -1");
        retval.replace(ptr(-1));
      }
    }
  });

  console.log("[+] Hooked libc:readlink");
})();

console.log("\n[✓] bypass_native.js — tous les hooks natifs installés\n");
