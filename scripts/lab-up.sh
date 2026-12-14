#!/usr/bin/env bash
# Début de session Learner Lab : provisionne l'infra puis configure le nœud.
#   ./scripts/lab-up.sh
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "==> Vérification des identifiants AWS (aws_session_token du lab)"
aws sts get-caller-identity --output table || {
  echo "Identifiants expirés : recopiez le bloc 'AWS CLI' de AWS Details dans ~/.aws/credentials" >&2
  exit 1
}

echo "==> Terraform apply"
cd "$ROOT_DIR/infra/terraform"
terraform init -input=false
terraform apply -input=false -auto-approve
IP=$(terraform output -raw public_ip)

echo "==> Ansible : configuration du nœud ${IP}"
cd "$ROOT_DIR/ansible"
ansible-galaxy collection install -r requirements.yml >/dev/null
ansible-playbook playbooks/site.yml
ansible-playbook playbooks/monitoring.yml

cat <<EOF

Infrastructure prête.
  SSH        : ssh -i ~/.ssh/labsuser.pem ubuntu@${IP}
  kubeconfig : export KUBECONFIG=${ROOT_DIR}/ansible/artifacts/kubeconfig
  Grafana    : http://${IP}:30300
  Prometheus : http://${IP}:30900
Déployez l'application : GitHub Actions > CD > Run workflow (ou scripts/deploy.sh).
N'oubliez pas : ./scripts/lab-down.sh en fin de session.
EOF
