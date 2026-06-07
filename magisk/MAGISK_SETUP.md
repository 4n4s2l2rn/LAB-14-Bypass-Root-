# Magisk — Notes de configuration (bypass système)

## Quand utiliser Magisk plutôt que Frida ?

| Critère | Frida/Objection | Magisk |
|---|---|---|
| Scope | Une app à la fois | Système entier |
| Setup | Rapide, aucun root permanent | Nécessite root + flash |
| Play Integrity | Non (fail Strong) | Oui (avec modules) |
| Détection Frida | Possible | Non applicable |
| Automatique au boot | Non | Oui |

---

## Étapes résumées

### 1. Rooter avec Magisk

1. Télécharger l'image boot de votre appareil (firmware OEM).
2. Patcher avec l'app **Magisk** : Installer > Patcher une image.
3. Flasher la boot image patchée :
   ```bash
   adb reboot bootloader
   fastboot flash boot magisk_patched.img
   fastboot reboot
   ```

### 2. Activer Zygisk

- Magisk app > Paramètres > activer **Zygisk**.
- Redémarrer.

### 3. Configurer la DenyList

- Magisk app > Paramètres > activer **DenyList**.
- Paramètres > Configurer DenyList.
- Cocher :
  - ✅ L'app cible (ex. `com.example.app`)
  - ✅ `com.google.android.gms` (Play Services)
  - ✅ `com.android.vending` (Play Store)

### 4. Modules recommandés

| Module | Rôle |
|---|---|
| **Play Integrity Fix** | Passer Basic/Device Integrity |
| **MagiskHide Props Config** | Modifier les props système (ro.build.*) |
| **Shamiko** (Zygisk) | Masquer le root plus agressivement |
| **LSPosed** | Framework Xposed pour hooks persistants |

Installez via Magisk app > Modules > Depuis le stockage.

### 5. Nettoyage après config

```bash
# Vider les données Play Store et Play Services
# puis redémarrer
adb shell pm clear com.android.vending
adb shell pm clear com.google.android.gms
adb reboot
```

### 6. Tester

```bash
# Vérifier que Play Integrity passe
# Installer "YASNAC" ou "Play Integrity API Checker" depuis le Play Store
```

---

## Limites connues

- **Strong Integrity** (niveau matériel) : non contournable sans vulnérabilité hardware.
- Les MAJ OTA peuvent casser le root → re-patcher la boot image.
- Certaines apps vérifient en plus Frida/Xposed → combiner avec les scripts du lab.

---

## Ressources

- [Magisk GitHub](https://github.com/topjohnwu/Magisk)
- [Play Integrity Fix](https://github.com/chiteroman/PlayIntegrityFix)
- [Shamiko](https://github.com/LSPosed/LSPosed.github.io/releases)
