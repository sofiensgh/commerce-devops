#!/usr/bin/env bash
# Déploie (ou met à jour) l'application sur le nœud k3s via SSH + Helm.
# Utilisé À L'IDENTIQUE par la CD GitHub Actions et en déploiement manuel :
#
#   HOST=<ip> SSH_KEY=~/.ssh/labsuser.pem REGISTRY=ghcr.io/<owner> \
#   IMAGE_TAG=<sha|latest> DB_PASSWORD='...' ./scripts/deploy.sh
#
# Variables optionnelles :
#   SSH_USER (ubuntu) | NAMESPACE (commerce) | RELEASE (commerce)
#   IMAGE_PULL_POLICY (Always) | SEED_DEMO_DATA (true) | GHCR_PULL_USER + GHCR_PULL_TOKEN (packages privés)
#   INGRESS_HOST ("" = toutes les requêtes sur l'IP)
set -euo pipefail

: "${HOST:?HOST (IP publique du nœud) est obligatoire}"
: "${SSH_KEY:?SSH_KEY (chemin de la clé privée) est obligatoire}"
: "${REGISTRY:?REGISTRY (ex. ghcr.io/mon-compte) est obligatoire}"
: "${IMAGE_TAG:?IMAGE_TAG est obligatoire}"
: "${DB_PASSWORD:?DB_PASSWORD est obligatoire}"
SSH_USER="${SSH_USER:-ubuntu}"
NAMESPACE="${NAMESPACE:-commerce}"
RELEASE="${RELEASE:-commerce}"
SEED_DEMO_DATA="${SEED_DEMO_DATA:-true}"
INGRESS_HOST="${INGRESS_HOST:-}"
IMAGE_PULL_POLICY="${IMAGE_PULL_POLICY:-Always}"   # IfNotPresent pour des images importées localement
DB_SECRET="${RELEASE}-db-credentials"
REMOTE_CHART="/tmp/${RELEASE}-chart"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SSH_OPTS=(-i "$SSH_KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -o ServerAliveInterval=20)
# Expansion côté client voulue (SC2029) : les variables sont résolues localement.
# shellcheck disable=SC2029
remote() { ssh "${SSH_OPTS[@]}" "${SSH_USER}@${HOST}" "$@"; }

log() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

log "Attente de SSH sur ${HOST}"
for i in $(seq 1 30); do
  if remote true 2>/dev/null; then break; fi
  [[ $i -eq 30 ]] && { echo "SSH injoignable sur ${HOST}" >&2; exit 1; }
  sleep 5
done

log "Vérification du cluster"
remote 'kubectl get nodes -o wide'

log "Copie du chart Helm"
remote "rm -rf ${REMOTE_CHART}"
scp "${SSH_OPTS[@]}" -q -r "${ROOT_DIR}/helm/commerce" "${SSH_USER}@${HOST}:${REMOTE_CHART}"

log "Namespace ${NAMESPACE}"
remote "kubectl create namespace ${NAMESPACE} --dry-run=client -o yaml | kubectl apply -f -"

# Le mot de passe passe par l'entrée standard de SSH : il n'apparaît ni dans
# la ligne de commande distante, ni dans les logs, ni dans le chart.
log "Secret PostgreSQL (${DB_SECRET})"
printf '%s' "$DB_PASSWORD" | remote "kubectl -n ${NAMESPACE} create secret generic ${DB_SECRET} \
  --from-literal=DB_USER=commerce --from-file=DB_PASSWORD=/dev/stdin \
  --dry-run=client -o yaml | kubectl apply -f -"

PULL_SECRET_SET=""
if [[ -n "${GHCR_PULL_TOKEN:-}" ]]; then
  log "Secret de pull GHCR (packages privés)"
  AUTH=$(printf '%s:%s' "${GHCR_PULL_USER:?GHCR_PULL_USER requis avec GHCR_PULL_TOKEN}" "$GHCR_PULL_TOKEN" | base64 | tr -d '\n')
  printf '{"auths":{"ghcr.io":{"auth":"%s"}}}' "$AUTH" | remote "kubectl -n ${NAMESPACE} create secret generic ghcr-pull \
    --type=kubernetes.io/dockerconfigjson --from-file=.dockerconfigjson=/dev/stdin \
    --dry-run=client -o yaml | kubectl apply -f -"
  PULL_SECRET_SET="--set 'global.imagePullSecrets[0].name=ghcr-pull'"
fi

# ServiceMonitor + dashboard seulement si kube-prometheus-stack est installé
# (sinon le CRD ServiceMonitor n'existe pas et Helm échouerait).
if remote 'kubectl get crd servicemonitors.monitoring.coreos.com >/dev/null 2>&1'; then
  MONITORING=true
else
  MONITORING=false
  echo "kube-prometheus-stack absent : ServiceMonitor désactivé (lancer ansible/playbooks/monitoring.yml)"
fi

log "helm upgrade --install ${RELEASE} (tag ${IMAGE_TAG})"
# --atomic : si les pods ne deviennent pas Ready, Helm fait un rollback automatique.
remote "helm upgrade --install ${RELEASE} ${REMOTE_CHART} \
  --namespace ${NAMESPACE} \
  --set global.imageRegistry=${REGISTRY} \
  --set global.imageTag=${IMAGE_TAG} \
  --set global.imagePullPolicy=${IMAGE_PULL_POLICY} \
  --set postgresql.auth.existingSecret=${DB_SECRET} \
  --set backend.seedDemoData=${SEED_DEMO_DATA} \
  --set-string ingress.host=${INGRESS_HOST} \
  --set monitoring.serviceMonitor.enabled=${MONITORING} \
  --set monitoring.grafanaDashboard.enabled=${MONITORING} \
  ${PULL_SECRET_SET} \
  --atomic --wait --timeout 6m --history-max 10"

log "État du déploiement"
remote "kubectl -n ${NAMESPACE} get pods,svc,ingress,pvc -o wide && helm -n ${NAMESPACE} history ${RELEASE} --max 5"

log "Smoke tests via l'Ingress"
BASE="http://${HOST}"
[[ -n "$INGRESS_HOST" ]] && BASE="http://${INGRESS_HOST}"
for i in $(seq 1 20); do
  if curl -fsS "${BASE}/api/health" && curl -fsS -o /dev/null "${BASE}/"; then
    echo; echo "OK : ${BASE}/ et ${BASE}/api/health répondent"
    exit 0
  fi
  sleep 3
done
echo "Les smoke tests ont échoué" >&2
exit 1
