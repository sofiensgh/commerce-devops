# =============================================================================
# Mise en veille (Windows PowerShell)  :  .\scripts\demo-stop.ps1
# Arrête l'instance EC2 : plus de frais de calcul (il ne reste que le disque et
# l'Elastic IP, environ 0,20 $/jour). Les données et la configuration sont
# conservées ; .\scripts\demo-start.ps1 relance tout.
# Pour TOUT supprimer après la soutenance : .\scripts\demo-destroy.ps1
# =============================================================================
$ErrorActionPreference = 'Stop'
$Region = 'us-east-1'
$id = aws ec2 describe-instances --region $Region `
    --filters 'Name=tag:Project,Values=commerce-devops' 'Name=tag:Role,Values=k3s-server' 'Name=instance-state-name,Values=pending,running' `
    --query 'Reservations[0].Instances[0].InstanceId' --output text
if (-not $id -or $id -eq 'None') { Write-Host 'Aucune instance en marche : rien à faire.'; exit 0 }
aws ec2 stop-instances --region $Region --instance-ids $id | Out-Null
aws ec2 wait instance-stopped --region $Region --instance-ids $id
Write-Host "Instance $id arrêtée. Pensez à cliquer sur End Lab." -ForegroundColor Green
