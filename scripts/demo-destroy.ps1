# =============================================================================
# Suppression DÉFINITIVE de toute l'infrastructure AWS (après la soutenance)
#   .\scripts\demo-destroy.ps1
# Lance `terraform destroy` dans un conteneur Docker (Docker Desktop requis) :
# VPC, Security Group, EC2, Elastic IP, paire de clés... tout est supprimé.
# =============================================================================
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
aws sts get-caller-identity --query Arn --output text
if ($LASTEXITCODE -ne 0) { Write-Host 'Session AWS expirée : démarrez le lab puis aws configure.' -ForegroundColor Red; exit 1 }

$answer = Read-Host 'Tout supprimer sur AWS (irréversible) ? Tapez OUI'
if ($answer -ne 'OUI') { Write-Host 'Annulé.'; exit 0 }

docker run --rm -v "${Root}:/repo" -v "$HOME\.aws:/root/.aws:ro" -w /repo/infra/terraform `
    hashicorp/terraform:1.14 destroy -auto-approve -input=false -no-color
Write-Host 'Infrastructure supprimée. Cliquez sur End Lab.' -ForegroundColor Green
