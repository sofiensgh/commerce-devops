output "instance_id" {
  description = "ID de l'instance EC2 k3s."
  value       = aws_instance.k3s.id
}

output "public_ip" {
  description = "IP publique (Elastic IP) du nœud k3s."
  value       = aws_eip.k3s.public_ip
}

output "security_group_id" {
  description = "Security group du nœud (utilisé par la CD pour ouvrir SSH au runner)."
  value       = aws_security_group.k3s.id
}

output "aws_account_id" {
  description = "Compte AWS du Learner Lab."
  value       = data.aws_caller_identity.current.account_id
}

output "lab_role_arn" {
  description = "ARN du rôle LabRole réutilisé (lu, jamais créé)."
  value       = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:role/LabRole"
}

output "ssh_command" {
  description = "Commande SSH vers le nœud."
  value       = "ssh -i ${var.ssh_private_key_path} ${var.ssh_user}@${aws_eip.k3s.public_ip}"
}

output "app_url" {
  description = "URL de l'application (Ingress Traefik)."
  value       = "http://${aws_eip.k3s.public_ip}"
}

output "grafana_url" {
  description = "URL Grafana (accessible depuis admin_cidr uniquement)."
  value       = "http://${aws_eip.k3s.public_ip}:${var.grafana_node_port}"
}

output "prometheus_url" {
  description = "URL Prometheus (accessible depuis admin_cidr uniquement)."
  value       = "http://${aws_eip.k3s.public_ip}:${var.prometheus_node_port}"
}
