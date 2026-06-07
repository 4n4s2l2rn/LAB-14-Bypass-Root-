# 🔓 Android Root Bypass Lab

> **Objectif** : comprendre et contourner les mécanismes de détection de root sur Android,
> dans un cadre de **pentesting mobile / recherche en sécurité / CTF**.
>
> **Niveau** : débutant → intermédiaire  
> **Outils couverts** : Frida · Objection · Medusa · Magisk

---

## ⚠️ Avertissement légal

Ce laboratoire est fourni **à des fins éducatives uniquement**.  
Testez **uniquement** sur des appareils et applications dont vous êtes propriétaire
ou pour lesquels vous disposez d'une **autorisation écrite**.  
Toute utilisation malveillante est illégale et contraire à l'éthique.

---

## 📁 Structure du projet

```
android-root-bypass-lab/
│
├── scripts/
│   ├── hello.js                 ← Étape 3  : test d'injection (sanity check)
│   ├── bypass_root_basic.js     ← Étape 4  : bypass couche Java  ✅ OBLIGATOIRE
│   ├── bypass_native.js         ← Étape 4.1: bypass couche C/C++ ✅ OBLIGATOIRE
│   ├── bypass_all.js            ← Bonus    : script tout-en-un
│   ├── enumerate_classes.js     ← Bonus    : trouver classes obfusquées
│   └── anti_frida_detection.js  ← Bonus    : masquer Frida à l'app
│
├── magisk/
│   └── MAGISK_SETUP.md          ← Étape 7  : guide Magisk complet
│
├── .gitignore
└── README.md                    ← vous êtes ici
```

---

## 🧰 Étape 1 — Préparer l'environnement

### 1.1 Installer Python et Frida (côté PC)

Frida est l'outil central du lab. Il s'installe comme un package Python classique.

```bash
# Vérifier que Python et pip sont disponibles
python --version
pip --version

# Installer Frida (client PC + outils CLI)
pip install --upgrade frida frida-tools

# Vérifier l'installation
frida --version
python -c "import frida; print(frida.__version__)"
```

> **Windows** : si la commande `frida` n'est pas reconnue après l'installation,
> ajoutez le dossier `Scripts` de Python à votre variable PATH :
> ```
> %USERPROFILE%\AppData\Roaming\Python\Python3xx\Scripts
> ```
> Ou utilisez toujours `python -m frida` à la place.

---

### 1.2 Installer ADB (Android Debug Bridge)

ADB permet de communiquer avec l'appareil Android depuis le PC.

**Télécharger :** https://developer.android.com/tools/releases/platform-tools

```bash
# Tester ADB après installation
adb version
adb devices
# Résultat attendu : votre appareil listé avec l'état "device"
```

**Activer le Débogage USB sur le téléphone :**
1. *Paramètres → À propos du téléphone → taper 7× sur "Numéro de build"*
2. *Paramètres → Système → Options développeur → activer "Débogage USB"*
3. Rebrancher le câble USB et **accepter** la boîte de dialogue sur le téléphone

> **Windows** : si l'appareil n'apparaît pas, installez le driver USB OEM
> (Samsung, Xiaomi, etc.) ou le Google USB Driver via le SDK Manager.

---

## 📲 Étape 2 — Démarrer frida-server sur l'appareil

Frida a besoin d'un serveur qui tourne **sur le téléphone** pour communiquer avec le client PC.

### 2.1 Identifier l'architecture du téléphone

```bash
adb shell getprop ro.product.cpu.abi
```

| Résultat | Signification |
|---|---|
| `arm64-v8a` | Téléphones récents (64 bits) — le plus courant |
| `armeabi-v7a` | Anciens téléphones (32 bits) |
| `x86_64` | Émulateurs Android Studio |

### 2.2 Télécharger frida-server

Rendez-vous sur : https://github.com/frida/frida/releases

Téléchargez le fichier : `frida-server-<VERSION>-android-<ARCH>.xz`

> ⚠️ **La version de frida-server doit être identique à `frida --version` côté PC.**

**Décompresser :**
- **Windows** : clic droit sur le `.xz` → *7-Zip → Extraire ici*
- **macOS / Linux** : `xz -d frida-server-*.xz`

### 2.3 Pousser et lancer frida-server sur le téléphone

```bash
# Copier le binaire sur le téléphone
adb push frida-server /data/local/tmp/

# Lui donner les droits d'exécution
adb shell chmod 755 /data/local/tmp/frida-server

# Le lancer (garder ce terminal ouvert)
adb shell "/data/local/tmp/frida-server -l 0.0.0.0"
```

En arrière-plan (si vous voulez libérer le terminal) :
```bash
adb shell "nohup /data/local/tmp/frida-server -l 0.0.0.0 >/dev/null 2>&1 &"
```

Si la connexion échoue, forwarder les ports :
```bash
adb forward tcp:27042 tcp:27042
adb forward tcp:27043 tcp:27043
```

### 2.4 Vérifier que tout fonctionne

```bash
frida-ps -Uai
# Doit afficher la liste des applications installées sur le téléphone
```

---

## 🧪 Étape 3 — Premier test d'injection Frida

Avant d'injecter de vrais hooks, on vérifie que Frida peut bien s'injecter dans une app.

**Fichier : `scripts/hello.js`**

```bash
frida -U -f com.example.app -l scripts/hello.js --no-pause
#         ↑         ↑                ↑                ↑
#    USB   spawn   package         script        ne pas attendre
```

**Sortie attendue dans le terminal :**
```
[+] Script injecté: Java.perform OK
[+] Package cible: com.example.app
```

**Glossaire des options Frida :**

| Option | Rôle |
|---|---|
| `-U` | Cibler un appareil connecté en USB |
| `-f <package>` | **Spawn** : Frida démarre l'app et injecte dès le début |
| `-n <process>` | **Attach** : s'attacher à une app déjà lancée |
| `-l <script>` | Charger un script JS |
| `--no-pause` | Ne pas suspendre l'app après injection |

> 💡 Si l'app crashe avec `-f`, utilisez `-n` : lancez l'app manuellement, puis :
> ```bash
> frida -U -n "NomDuProcessus" -l scripts/hello.js
> ```

---

## 🛡️ Étape 4 — Bypass de la détection root (couche Java)

### Comment une app détecte le root (Java)

Les apps Android utilisent plusieurs méthodes Java pour détecter le root :

| Méthode | Ce qu'elle vérifie |
|---|---|
| `android.os.Build.TAGS` | Contient `test-keys` sur les ROMs rootées |
| `java.io.File.exists()` | Cherche `/system/bin/su`, `/system/xbin/su`… |
| `Runtime.getRuntime().exec("su")` | Essaie d'exécuter `su` |
| `RootBeer.isRooted()` | Bibliothèque tierce qui combine plusieurs checks |

### Lancer le bypass Java

**Fichier : `scripts/bypass_root_basic.js`**

```bash
frida -U -f com.example.app -l scripts/bypass_root_basic.js --no-pause
```

**Ce que le script fait concrètement :**

```
Hook 1 : Build.TAGS           → force la valeur "release-keys" (non suspecte)
Hook 2 : RootBeer.isRooted()  → retourne toujours false
Hook 3 : File.exists()        → retourne false pour /system/bin/su, etc.
Hook 4 : Runtime.exec()       → remplace "su" par "echo" (commande inoffensive)
Hook 5 : ProcessBuilder       → bloque les commandes suspectes
```

**Logs attendus dans le terminal :**
```
[+] Build.TAGS        -> release-keys
[*] RootBeer absent
[+] File.exists       hook OK
[+] Runtime.exec      hooks OK (4 overloads)
[+] ProcessBuilder.start hook installé
[✓] bypass_root_basic.js — tous les hooks Java installés
```

Puis, quand l'app fait ses vérifications :
```
[+] File.exists bypass: /system/bin/su -> false
[+] Blocked Runtime.exec(String): su
```

---

## ⚙️ Étape 4.1 — Bypass natif (code C/C++)

Certaines apps ne se limitent pas à Java : elles cherchent `su` directement via des
appels système C (libc). Les hooks Java ne suffisent plus.

### Appels bloqués par `bypass_native.js`

| Appel libc | Rôle dans la détection |
|---|---|
| `open` / `openat` | Ouvrir un fichier suspect |
| `access` / `faccessat` | Vérifier l'existence d'un fichier |
| `stat` / `lstat` | Lire les métadonnées d'un fichier |
| `fopen` | Ouvrir un flux de fichier |
| `readlink` | Suivre un lien symbolique |

### Lancer les deux couches ensemble

**Fichier : `scripts/bypass_native.js`**

```bash
frida -U -f com.example.app \
  -l scripts/bypass_root_basic.js \
  -l scripts/bypass_native.js \
  --no-pause
```

### Découvrir les chemins réellement accédés (avant d'éditer les listes)

```bash
frida-trace -U -i open -i access -i stat -i openat -i fopen -i readlink com.example.app
```

Cette commande trace tous les appels fichiers en temps réel — très utile pour voir
exactement ce que l'app cherche et adapter la liste `SUS_PATHS` dans le script.

---

## ⚡ Bonus — Script tout-en-un

Si vous voulez tout activer d'un coup (Java + natif + anti-détection Frida) :

```bash
frida -U -f com.example.app -l scripts/bypass_all.js --no-pause
```

---

## 🔍 Bonus — Trouver des classes obfusquées

Quand une app est obfusquée (noms de classes illisibles), ce script liste
toutes les classes chargées et filtre celles qui contiennent des mots-clés suspects.

```bash
frida -U -f com.example.app -l scripts/enumerate_classes.js --no-pause
```

Modifiez le tableau `FILTER` dans le script selon votre cible :
```js
const FILTER = ["root", "rootbeer", "jailbreak", "superuser", "su", "magisk"];
```

---

## 🎭 Bonus — Masquer Frida à l'app

Certaines apps détectent la présence de Frida lui-même (ports ouverts, threads suspects…).

```bash
frida -U -f com.example.app -l scripts/anti_frida_detection.js --no-pause
```

Ce que le script masque :
- Variables d'environnement `FRIDA_*`
- Tentatives de connexion aux ports `27042` / `27043`
- Threads nommés `gum-js-loop`, `pool-frida`
- Lignes de `/proc/self/maps` contenant "frida"

---

## 🎯 Étape 5 — Objection (alternative simplifiée à Frida)

Objection est une surcouche à Frida avec des commandes prêtes à l'emploi,
sans avoir à écrire de scripts JS.

```bash
pip install --upgrade objection
objection --version
```

**Lancer avec bypass root automatique dès le démarrage :**
```bash
objection -g com.example.app explore --startup-command "android root disable"
```

**Ou depuis le prompt interactif d'Objection :**
```bash
objection -g com.example.app explore
# Dans le prompt Objection qui s'ouvre :
android root disable
```

**Ce que `android root disable` fait automatiquement :**
- `Build.TAGS` → valeur non suspecte
- `File.exists()` sur su/busybox → `false`
- `Runtime.exec("su"…)` → bloqué
- RootBeer patché si détecté

> Si l'app utilise du code natif agressif, combinez avec `bypass_native.js` (Étape 4.1).

---

## 🐙 Étape 6 — Medusa

Medusa est un framework de pentesting mobile basé sur Frida avec des modules pré-écrits.

```bash
git clone <URL_Medusa>
cd Medusa
pip install -r requirements.txt

# Bypass root via module dédié
python medusa.py --usb --spawn com.example.app --module root-bypass
# ou
medusa --usb --attach "NomDuProcessus" --module root-bypass
```

En cas d'échec de Medusa, repassez sur Frida pur (Étape 4).

---

## 🏗️ Étape 7 — Magisk (masquage système)

Frida/Objection = contournement **à l'exécution** (dans l'app, à chaque lancement).  
Magisk = masquage **au niveau système** (permanent, pour toutes les apps).

**Quand préférer Magisk :**
- L'app vérifie Play Integrity / SafetyNet (services Google)
- Elle lit des propriétés système profondes (`ro.build.*`)
- Vous voulez un masquage global sans ré-injecter à chaque démarrage

→ Guide complet : [`magisk/MAGISK_SETUP.md`](magisk/MAGISK_SETUP.md)

**Résumé des étapes Magisk :**
1. Flasher la boot image patchée par Magisk
2. Activer **Zygisk** dans les paramètres Magisk
3. Configurer la **DenyList** : app cible + Play Services + Play Store
4. Installer les modules : Play Integrity Fix, Shamiko, MagiskHide Props Config
5. Vider les données Play Store/Services + redémarrer + tester

> **Limite connue** : Strong Integrity (niveau matériel) n'est pas contournable
> sans vulnérabilité hardware spécifique.

---

## 🔧 Étape 8 — Dépannage

### `frida: command not found`
```bash
python -m pip install --upgrade frida frida-tools
# Puis ajouter le dossier Scripts Python au PATH
```

### `unable to connect to remote frida-server`
```bash
adb devices                          # doit afficher "device" (pas "unauthorized")
adb shell ps | grep frida            # frida-server doit apparaître
frida --version                      # version client == version serveur ?
adb forward tcp:27042 tcp:27042      # tenter le forwarding de ports
```

### L'app crashe dès l'injection avec `-f`
- Essayez `-n` (attach) : ouvrez l'app manuellement, puis attachez Frida
- Injectez d'abord `hello.js` seul pour isoler le problème
- Ajoutez les hooks un par un jusqu'à trouver le coupable

### Classes introuvables (obfuscation)
```bash
frida -U -f com.example.app -l scripts/enumerate_classes.js --no-pause
# Modifiez FILTER dans le script avec vos mots-clés
```

### L'app détecte Frida lui-même
```bash
# Ajouter anti_frida_detection.js à votre commande
frida -U -f com.example.app \
  -l scripts/anti_frida_detection.js \
  -l scripts/bypass_root_basic.js \
  --no-pause

# Ou attacher après le lancement (-n au lieu de -f)
```

### Permissions insuffisantes (appareil non rooté)
Sur un appareil non rooté, vous pouvez hooker les apps utilisateur normales,
mais pas les processus système ou les apps avec `android:sharedUserId="android.uid.system"`.

---

## ✅ Check-list du lab (à cocher dans l'ordre)

- [ ] `python --version` et `frida --version` OK
- [ ] `adb devices` → appareil en état `device`
- [ ] `frida-server` lancé sur le téléphone
- [ ] `frida-ps -Uai` → liste les apps du téléphone
- [ ] `hello.js` s'injecte sans erreur → log `[+] Script injecté` visible
- [ ] `bypass_root_basic.js` → logs `[+] Build.TAGS`, `[+] File.exists`, etc.
- [ ] `bypass_native.js` → logs `[+] Hooked libc:open`, etc. (si l'app utilise du natif)
- [ ] Objection : `android root disable` fonctionne sur l'app cible
- [ ] Medusa : module `root-bypass` injecté et visible dans les logs
- [ ] Magisk : Zygisk + DenyList configurés (si masquage système requis)

---

## 📸 Screenshots utiles pour enrichir ce README

Voici les captures les plus parlantes à ajouter dans `docs/screenshots/` :

| Capture | Commande à lancer |
|---|---|
| Appareil reconnu | `adb devices` |
| Apps listées | `frida-ps -Uai` |
| Injection réussie | `frida -U -f <pkg> -l hello.js --no-pause` |
| Bypass Java actif | `frida -U -f <pkg> -l bypass_root_basic.js --no-pause` |
| Bypass natif actif | Combiné avec `bypass_native.js` |
| Prompt Objection | `objection -g <pkg> explore` puis `android root disable` |
| Trace d'accès fichiers | `frida-trace -U -i open -i access <pkg>` |

Pour les inclure dans le README :
```markdown
![adb devices](docs/screenshots/adb_devices.png)
```

---

## 📚 Ressources complémentaires

| Ressource | Lien |
|---|---|
| Documentation Frida | https://frida.re/docs/ |
| Objection GitHub | https://github.com/sensepost/objection |
| Frida CodeShare (scripts communautaires) | https://codeshare.frida.re/ |
| Magisk GitHub | https://github.com/topjohnwu/Magisk |
| Play Integrity Fix | https://github.com/chiteroman/PlayIntegrityFix |
| Mobile Security Framework (MobSF) | https://github.com/MobSF/Mobile-Security-Framework-MobSF |
| Android Platform Tools (ADB) | https://developer.android.com/tools/releases/platform-tools |

---

## 📄 Licence

Ce projet est distribué sous licence **MIT** — utilisation éducative et recherche en sécurité uniquement.
