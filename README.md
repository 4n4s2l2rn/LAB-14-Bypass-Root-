# 🔓 Android Root Bypass Lab

> **Objectif pédagogique** : apprendre à analyser et contourner les mécanismes de détection de root sur Android, dans un contexte de pentesting mobile / CTF / recherche en sécurité.  
> **Niveau** : débutant → intermédiaire.  
> **Outils** : Frida · Objection · Medusa · Magisk

---

## ⚠️ Avertissement légal

Ce lab est fourni **à des fins éducatives uniquement**.  
Testez **uniquement** sur des appareils et applications dont vous êtes propriétaire ou pour lesquels vous avez une autorisation écrite.  
Toute utilisation malveillante est illégale et contraire à l'éthique.

---

## 📁 Structure du repo

```
android-root-bypass-lab/
├── scripts/
│   ├── hello.js                  # Sanity check Frida
│   ├── bypass_root_basic.js      # Hooks Java (Build.TAGS, File, Runtime…)
│   ├── bypass_native.js          # Hooks libc (open, stat, access…)
│   ├── bypass_all.js             # Script tout-en-un
│   ├── enumerate_classes.js      # Finder de classes obfusquées
│   └── anti_frida_detection.js   # Masquer Frida à l'app
├── magisk/
│   └── MAGISK_SETUP.md           # Guide Magisk + DenyList + modules
├── push_to_github.sh             # Script d'init et push Git
├── .gitignore
└── README.md                     ← vous êtes ici
```

---

## 🧰 Étape 1 — Préparer l'environnement

### 1.1 Python & Frida (côté PC)

```bash
# Vérifier Python
python --version
pip --version

# Installer Frida
pip install --upgrade frida frida-tools

# Vérifier
frida --version
python -c "import frida; print(frida.__version__)"
```

> **Windows** : si `frida` n'est pas reconnu, ajoutez `%USERPROFILE%\AppData\Roaming\Python\Python3xx\Scripts` au PATH, ou utilisez `python -m pip install ...`.

### 1.2 ADB (Android Platform Tools)

1. Télécharger : <https://developer.android.com/tools/releases/platform-tools>
2. Extraire et ajouter au PATH.
3. Activer le **Débogage USB** sur le téléphone :
   - *Paramètres → À propos → tapez 7× sur "Numéro de build"*
   - *Paramètres → Système → Options développeur → Débogage USB*
4. Brancher et accepter la boîte de dialogue.

```bash
adb version
adb devices
# Attendu : votre appareil listé avec l'état "device"
```

> **Screenshot recommandé** : `adb devices` avec l'appareil visible → idéal pour la doc du lab.

---

## 📲 Étape 2 — Démarrer frida-server sur l'appareil

### 2.1 Trouver l'architecture

```bash
adb shell getprop ro.product.cpu.abi
# Exemples : arm64-v8a · armeabi-v7a · x86_64
```

### 2.2 Télécharger frida-server

Allez sur <https://github.com/frida/frida/releases> et téléchargez :  
`frida-server-<VERSION>-android-<ARCH>.xz`

> ⚠️ La version doit correspondre exactement à `frida --version` côté PC.

**Décompresser :**
```bash
# macOS / Linux
xz -d frida-server-*.xz

# Windows → utilisez 7-Zip (clic droit → Extraire ici)
```

### 2.3 Pousser et lancer

```bash
adb push frida-server /data/local/tmp/
adb shell chmod 755 /data/local/tmp/frida-server

# Lancement (garder le terminal ouvert)
adb shell "/data/local/tmp/frida-server -l 0.0.0.0"

# Ou en arrière-plan
adb shell "nohup /data/local/tmp/frida-server -l 0.0.0.0 >/dev/null 2>&1 &"

# Forwarding de ports (si nécessaire)
adb forward tcp:27042 tcp:27042
adb forward tcp:27043 tcp:27043
```

### 2.4 Valider

```bash
frida-ps -Uai
# Doit lister les apps de l'appareil
```

> **Screenshot recommandé** : sortie de `frida-ps -Uai` — prouve que le setup fonctionne.

---

## 🧪 Étape 3 — Premier test Frida

```bash
frida -U -f <package> -l scripts/hello.js --no-pause
```

**Sortie attendue :**
```
[+] Script injecté: Java.perform OK
[+] Package cible: com.example.app
```

> Si l'app crashe avec `-f` (spawn), essayez `-n` (attach après lancement manuel) :
> ```bash
> frida -U -n "NomDuProcessus" -l scripts/hello.js
> ```

---

## 🛡️ Étape 4 — Bypass de la détection root (Java)

```bash
frida -U -f <package> -l scripts/bypass_root_basic.js --no-pause
```

**Ce que fait le script :**

| Hook | Effet |
|---|---|
| `android.os.Build.TAGS` | Force `release-keys` |
| `RootBeer.isRooted()` | Retourne `false` |
| `File.exists()` | `false` pour `/system/bin/su`, etc. |
| `Runtime.exec()` | Bloque `su`, `busybox`, `which su` |
| `ProcessBuilder.start()` | Bloque les commandes suspectes |

**Logs attendus :**
```
[+] Build.TAGS        -> release-keys
[+] File.exists bypass: /system/bin/su -> false
[+] Blocked Runtime.exec(String): su
[✓] bypass_root_basic.js — tous les hooks Java installés
```

> **Screenshot recommandé** : ces logs dans le terminal Frida.

### 4.1 Cas natif (code C/C++)

```bash
frida -U -f <package> -l scripts/bypass_root_basic.js -l scripts/bypass_native.js --no-pause
```

**Découverte des chemins réels avec frida-trace :**
```bash
frida-trace -U -i open -i access -i stat -i openat -i fopen -i readlink <package>
```

---

## ⚡ Étape 4 bis — Script tout-en-un

```bash
frida -U -f <package> -l scripts/bypass_all.js --no-pause
```

Combine Java + natif + anti-détection Frida en un seul fichier.

---

## 🔍 Étape 4 ter — Apps obfusquées

Si les noms de classes sont masqués :

```bash
frida -U -f <package> -l scripts/enumerate_classes.js --no-pause
```

Modifiez `FILTER` dans le script pour cibler vos mots-clés (`root`, `ssl`, `debug`…).

---

## 🎯 Étape 5 — Objection (interface simplifiée)

```bash
pip install --upgrade objection
objection --version
```

**Lancer avec bypass root automatique :**
```bash
objection -g <package> explore --startup-command "android root disable"
```

**Ou depuis le prompt interactif :**
```bash
objection -g <package> explore
# Dans le prompt :
android root disable
```

**Ce que fait `android root disable` :**
- `Build.TAGS` → non suspect
- `File.exists()` sur su/busybox → `false`
- `Runtime.exec("su"…)` → bloqué
- RootBeer patché si présent

> **Screenshot recommandé** : prompt Objection avec `android root disable` et sa sortie.

---

## 🐙 Étape 6 — Medusa

```bash
git clone <URL_Medusa>
cd Medusa
pip install -r requirements.txt

# Bypass root
python medusa.py --usb --spawn <package> --module root-bypass
# ou
medusa --usb --attach "NomDuProcessus" --module root-bypass
```

En cas d'échec, repassez sur Frida pur (Étape 4).

---

## 🏗️ Étape 7 — Magisk (masquage système)

À utiliser si l'app vérifie Play Integrity / SafetyNet ou des props système profondes.  
→ Voir [`magisk/MAGISK_SETUP.md`](magisk/MAGISK_SETUP.md) pour le guide complet.

**Résumé :**
1. Rooter avec Magisk (boot image patchée)
2. Activer **Zygisk**
3. Configurer la **DenyList** (app cible + Play Services + Play Store)
4. Installer les modules : Play Integrity Fix, Shamiko, MagiskHide Props Config
5. Nettoyer les données Play Store/Services + redémarrer

---

## 🔧 Étape 8 — Dépannage

### `frida: command not found`
```bash
python -m pip install --upgrade frida frida-tools
# Puis ajouter le dossier Scripts de Python au PATH
```

### `unable to connect to remote frida-server`
```bash
adb devices                          # doit afficher "device"
adb shell ps | grep frida            # frida-server doit tourner
frida --version                      # vérifier version client = serveur
adb forward tcp:27042 tcp:27042      # forwarder si besoin
```

### L'app crashe dès l'injection
- Utilisez `-n` (attach) plutôt que `-f` (spawn)
- Commencez par `hello.js` seul, ajoutez les hooks un par un
- Commentez les hooks jusqu'à isoler le coupable

### Classes obfusquées
```bash
frida -U -f <package> -l scripts/enumerate_classes.js --no-pause
```

### L'app détecte Frida
```bash
frida -U -f <package> -l scripts/anti_frida_detection.js --no-pause
```

### Permissions Android insuffisantes
Sur appareil non rooté, vous pouvez hooker les apps utilisateur mais pas les processus système.

---

## ✅ Check-list rapide

- [ ] `python` et `pip` OK ; version Frida notée
- [ ] `adb devices` → état `device`
- [ ] `frida-server` lancé → `frida-ps -Uai` liste les apps
- [ ] `hello.js` s'injecte sans erreur
- [ ] `bypass_root_basic.js` neutralise les checks Java
- [ ] `bypass_native.js` neutralise les checks natifs (si besoin, après `frida-trace`)
- [ ] Objection : `android root disable` fonctionne
- [ ] Medusa : module `root-bypass` injecté et visible dans les logs
- [ ] Magisk : Zygisk + DenyList configurés si masquage système requis

---

## 📸 Screenshots utiles pour le README

Si vous souhaitez enrichir ce README, voici les captures les plus parlantes à ajouter :

1. **`adb devices`** — appareil listé avec état `device`
2. **`frida-ps -Uai`** — liste des apps de l'appareil
3. **Injection de `hello.js`** — log `[+] Script injecté`
4. **`bypass_root_basic.js` en action** — logs `[+] Build.TAGS`, `[+] File.exists bypass`, etc.
5. **Objection `android root disable`** — prompt et sortie
6. **`frida-trace`** — liste de chemins accédés par l'app

> Placez vos captures dans un dossier `docs/screenshots/` et référencez-les ici avec `![description](docs/screenshots/nom.png)`.

---

## 📚 Ressources

- [Frida Documentation](https://frida.re/docs/)
- [Objection GitHub](https://github.com/sensepost/objection)
- [Magisk GitHub](https://github.com/topjohnwu/Magisk)
- [Play Integrity Fix](https://github.com/chiteroman/PlayIntegrityFix)
- [Frida CodeShare](https://codeshare.frida.re/) — scripts communautaires
- [Mobile Security Framework (MobSF)](https://github.com/MobSF/Mobile-Security-Framework-MobSF)

---

## 📄 Licence

Ce projet est publié sous licence **MIT**.  
Il est destiné à un usage éducatif et de recherche en sécurité uniquement.
