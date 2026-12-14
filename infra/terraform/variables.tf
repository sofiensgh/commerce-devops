variable "aws_region" {
  description = "Région AWS. Le Learner Lab n'autorise que us-east-1 et us-west-2."
  type        = string
  default     = "us-east-1"

  validation {
    condition     = contains(["us-east-1", "us-west-2"], var.aws_region)
    error_message = "AWS Academy Learner Lab : seules us-east-1 et us-west-2 sont autorisées."
  }
}

variable "aws_profile" {
  description = "Profil de ~/.aws/credentials contenant les identifiants du lab."
  type        = string
  default     = "default"
}

variable "project_name" {
  description = "Préfixe des noms et tag Project (utilisé aussi par la CD pour retrouver l'instance)."
  type        = string
  default     = "commerce-devops"
}

variable "owner" {
  description = "Tag Owner (votre nom / groupe)."
  type        = string
  default     = "etudiant"
}

variable "instance_type" {
  description = "Type EC2. t3.large (2 vCPU / 8 Go) est nécessaire pour k3s + Prometheus + Grafana. Le Learner Lab refuse les types > large."
  type        = string
  default     = "t3.large"

  validation {
    condition     = can(regex("^t[23]\\.(micro|small|medium|large)$", var.instance_type))
    error_message = "Utilisez un type t2/t3 jusqu'à large (contrainte budget/quotas du Learner Lab)."
  }
}

variable "root_volume_size" {
  description = "Taille du disque racine (Go). Images + données PostgreSQL + Prometheus."
  type        = number
  default     = 30
}

variable "key_name" {
  description = "Paire de clés EC2. Le Learner Lab fournit `vockey` (clé privée labsuser.pem à télécharger depuis AWS Details)."
  type        = string
  default     = "vockey"
}

variable "ssh_public_key" {
  description = "Clé publique SSH à importer (paire dédiée au projet). Vide = utiliser key_name existant (vockey)."
  type        = string
  default     = ""
}

variable "ssh_private_key_path" {
  description = "Chemin LOCAL de la clé privée (écrit dans l'inventaire Ansible)."
  type        = string
  default     = "~/.ssh/labsuser.pem"
}

variable "ssh_user" {
  description = "Utilisateur SSH de l'AMI Ubuntu."
  type        = string
  default     = "ubuntu"
}

variable "admin_cidr" {
  description = "Votre IP publique en /32 (curl https://checkip.amazonaws.com). Seule autorisée en SSH, API K8s, Grafana et Prometheus."
  type        = string

  validation {
    condition     = can(cidrhost(var.admin_cidr, 0)) && var.admin_cidr != "0.0.0.0/0"
    error_message = "admin_cidr doit être un CIDR valide et pas 0.0.0.0/0 (ex. 41.226.10.20/32)."
  }
}

variable "vpc_cidr" {
  description = "Plage d'adresses du VPC."
  type        = string
  default     = "10.20.0.0/16"
}

variable "public_subnet_cidr" {
  description = "Plage du sous-réseau public."
  type        = string
  default     = "10.20.1.0/24"
}

variable "lab_instance_profile" {
  description = "Instance profile PRÉ-EXISTANT du Learner Lab (associé au rôle LabRole). On ne crée JAMAIS de rôle IAM."
  type        = string
  default     = "LabInstanceProfile"
}

variable "grafana_node_port" {
  description = "NodePort exposant Grafana."
  type        = number
  default     = 30300
}

variable "prometheus_node_port" {
  description = "NodePort exposant Prometheus."
  type        = number
  default     = 30900
}
