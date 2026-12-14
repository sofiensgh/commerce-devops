#!/usr/bin/env bash
# Fin de session Learner Lab : détruit TOUT ce que Terraform a créé
# (EC2, EIP, VPC, SG...) pour ne plus consommer de crédit.
#   ./scripts/lab-down.sh
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

aws sts get-caller-identity >/dev/null || {
  echo "Identifiants expirés : redémarrez le lab et mettez à jour ~/.aws/credentials avant de détruire." >&2
  exit 1
}

cd "$ROOT_DIR/infra/terraform"
terraform destroy -input=false -auto-approve
rm -f "$ROOT_DIR/ansible/inventory/hosts.ini" "$ROOT_DIR/ansible/artifacts/kubeconfig"

echo "==> Ressources restantes portant le tag Project=commerce-devops (doit être vide) :"
aws resourcegroupstaggingapi get-resources \
  --tag-filters Key=Project,Values=commerce-devops \
  --query 'ResourceTagMappingList[].ResourceARN' --output text
echo "Pensez aussi à cliquer sur 'End Lab' dans AWS Academy."
