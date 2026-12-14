# =============================================================================
# Démarrage de la démo (Windows PowerShell)  :  .\scripts\demo-start.ps1
# Prérequis : lab AWS démarré (voyant vert) + `aws configure` fait avec les
# identifiants du jour (AWS Details > AWS CLI).
#   1. vérifie la session AWS        4. met à jour les secrets AWS de GitHub (CD)
#   2. démarre l'instance si besoin  5. attend que l'application réponde
#   3. autorise l'IP actuelle (SSH, Grafana, Prometheus) dans le Security Group
#   6. affiche les URL + mot de passe Grafana et ouvre les pages dans le navigateur
# =============================================================================
param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$Root    = Split-Path -Parent $PSScriptRoot
$Region  = 'us-east-1'
$Project = 'commerce-devops'
$Repo    = 'sofiensgh/commerce-devops'
$Gh      = 'C:\Program Files\GitHub CLI\gh.exe'

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

Step 'Vérification de la session AWS'
$arn = aws sts get-caller-identity --query Arn --output text 2>$null
if (-not $arn) {
    Write-Host "Identifiants AWS invalides ou expirés." -ForegroundColor Red
    Write-Host "Démarrez le lab, puis : aws configure  (copier les 3 valeurs de AWS Details > AWS CLI)"
    exit 1
}
Write-Host "OK : $arn"

Step "Recherche de l'instance k3s"
$info = aws ec2 describe-instances --region $Region `
    --filters "Name=tag:Project,Values=$Project" "Name=tag:Role,Values=k3s-server" "Name=instance-state-name,Values=pending,running,stopping,stopped" `
    --query 'Reservations[0].Instances[0].[InstanceId,State.Name,SecurityGroups[0].GroupId]' --output text
$id, $state, $sg = $info -split '\s+'
if (-not $id -or $id -eq 'None') { Write-Host "Aucune instance trouvée (infrastructure détruite ?)" -ForegroundColor Red; exit 1 }
Write-Host "Instance $id : $state"
if ($state -ne 'running') {
    if ($state -eq 'stopping') { aws ec2 wait instance-stopped --region $Region --instance-ids $id }
    Step "Démarrage de l'instance (1 à 2 min)"
    aws ec2 start-instances --region $Region --instance-ids $id | Out-Null
    aws ec2 wait instance-running --region $Region --instance-ids $id
}
$ip = aws ec2 describe-instances --region $Region --instance-ids $id --query 'Reservations[0].Instances[0].PublicIpAddress' --output text

Step 'Autorisation de votre IP actuelle dans le Security Group'
$myIp = (Invoke-RestMethod -Uri 'https://checkip.amazonaws.com').Trim()
foreach ($port in 22, 6443, 30300, 30900) {
    $exists = aws ec2 describe-security-group-rules --region $Region `
        --filters "Name=group-id,Values=$sg" `
        --query "SecurityGroupRules[?FromPort==``$port`` && CidrIpv4=='$myIp/32'] | length(@)" --output text
    if ($exists -eq '0') {
        aws ec2 authorize-security-group-ingress --region $Region --group-id $sg `
            --ip-permissions "IpProtocol=tcp,FromPort=$port,ToPort=$port,IpRanges=[{CidrIp=$myIp/32,Description=demo}]" | Out-Null
    }
}
Write-Host "IP $myIp autorisée (ports 22, 6443, 30300, 30900)"

Step 'Mise à jour des secrets AWS de GitHub (pour la CD)'
if (Test-Path $Gh) {
    foreach ($k in 'aws_access_key_id', 'aws_secret_access_key', 'aws_session_token') {
        $v = (aws configure get $k).Trim()
        & $Gh secret set $k.ToUpper() --body $v --env learner-lab -R $Repo | Out-Null
    }
    Write-Host 'Secrets AWS_* de l''environnement learner-lab mis à jour'
} else {
    Write-Host 'GitHub CLI absente : secrets non mis à jour (la CD échouera)' -ForegroundColor Yellow
}

Step "Attente de l'application (k3s redémarre les pods, jusqu'à 3 min)"
$ok = $false
for ($i = 0; $i -lt 60; $i++) {
    try {
        $h = Invoke-RestMethod -Uri "http://$ip/api/health" -TimeoutSec 5
        if ($h.status -eq 'ok') { $ok = $true; break }
    } catch { }
    Start-Sleep -Seconds 5
}
if ($ok) { Write-Host 'Application prête' -ForegroundColor Green }
else { Write-Host "L'application ne répond pas encore : relancez ce script dans 1 minute." -ForegroundColor Yellow }

$grafanaPwd = ''
$secretsFile = Join-Path $Root '.demo-secrets.local'
if (Test-Path $secretsFile) {
    $grafanaPwd = ((Get-Content $secretsFile | Where-Object { $_ -like 'GRAFANA_ADMIN_PASSWORD=*' }) -split '=', 2)[1]
}

Write-Host ''
Write-Host '================== DÉMO PRÊTE ==================' -ForegroundColor Green
Write-Host "Application  : http://$ip/"
Write-Host "API (santé)  : http://$ip/api/health"
Write-Host "Grafana      : http://${ip}:30300   (admin / $grafanaPwd)"
Write-Host "Prometheus   : http://${ip}:30900/targets"
Write-Host "GitHub       : https://github.com/$Repo/actions"
Write-Host "SSH          : ssh -i $HOME\.ssh\commerce-devops ubuntu@$ip"
Write-Host '================================================' -ForegroundColor Green

if (-not $NoBrowser) {
    Start-Process "http://$ip/"
    Start-Process "http://${ip}:30300"
    Start-Process "https://github.com/$Repo/actions"
}
