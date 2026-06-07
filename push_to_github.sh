#!/usr/bin/env bash
# push_to_github.sh — Initialise le repo et pousse sur GitHub
# Usage: bash push_to_github.sh <GITHUB_USERNAME> <REPO_NAME>
#
# Pré-requis:
#   - git installé (git --version)
#   - GitHub CLI installé : https://cli.github.com/   OU un repo déjà créé manuellement
#   - Être authentifié : gh auth login

set -euo pipefail

GITHUB_USER="${1:-YOUR_USERNAME}"
REPO_NAME="${2:-android-root-bypass-lab}"

echo ""
echo "╔══════════════════════════════════════════════╗"
echo "║  Push Android Root Bypass Lab → GitHub       ║"
echo "╚══════════════════════════════════════════════╝"
echo ""

# ── 1. Init git ──────────────────────────────────────
if [ ! -d ".git" ]; then
  git init
  echo "[+] git init OK"
fi

# ── 2. .gitignore ────────────────────────────────────
cat > .gitignore << 'EOF'
# OS
.DS_Store
Thumbs.db

# Éditeurs
.vscode/
.idea/
*.swp

# Frida / outils
__pycache__/
*.pyc
frida-server*
*.xz
EOF
echo "[+] .gitignore créé"

# ── 3. Commit initial ────────────────────────────────
git add -A
git commit -m "feat: initial commit — Android root bypass lab (Frida/Objection/Magisk)" || echo "[*] Rien à committer"

# ── 4. Créer le repo GitHub (nécessite gh CLI) ───────
if command -v gh &> /dev/null; then
  echo "[*] Création du repo GitHub via gh CLI…"
  gh repo create "${GITHUB_USER}/${REPO_NAME}" \
    --public \
    --description "Lab Android root bypass : Frida, Objection, Medusa, Magisk" \
    --source=. \
    --remote=origin \
    --push \
    && echo "[+] Repo créé et pushé !" \
    || echo "[-] gh repo create a échoué (repo existe déjà ?)"
else
  echo "[!] gh CLI non trouvé — créez le repo manuellement sur https://github.com/new"
  echo "    puis lancez :"
  echo ""
  echo "    git remote add origin https://github.com/${GITHUB_USER}/${REPO_NAME}.git"
  echo "    git branch -M main"
  echo "    git push -u origin main"
fi

echo ""
echo "[✓] Terminé"
