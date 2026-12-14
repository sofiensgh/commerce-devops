#!/usr/bin/env bash
# Les identifiants du Learner Lab expirent à chaque fin de session (~4 h).
# Ce script recopie ceux de ~/.aws/credentials dans les secrets de
# l'environnement GitHub "learner-lab" (nécessite la CLI gh connectée).
#   ./scripts/update-github-aws-secrets.sh [profil]
set -euo pipefail
PROFILE="${1:-default}"
ENVIRONMENT="${GH_ENVIRONMENT:-learner-lab}"

for key in aws_access_key_id aws_secret_access_key aws_session_token; do
  value=$(aws configure get "$key" --profile "$PROFILE")
  [[ -z "$value" ]] && { echo "$key absent du profil $PROFILE" >&2; exit 1; }
  # La valeur est passée par stdin : elle n'apparaît pas dans l'historique du shell.
  printf '%s' "$value" | gh secret set "$(echo "$key" | tr '[:lower:]' '[:upper:]')" --env "$ENVIRONMENT"
done
echo "Secrets AWS_* mis à jour dans l'environnement GitHub '$ENVIRONMENT'."
