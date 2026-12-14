###############################################################################
# Données : on LIT des ressources existantes (aucune création IAM)
###############################################################################

data "aws_availability_zones" "available" {
  state = "available"
}

# Dernière AMI Ubuntu 24.04 LTS officielle (compte Canonical).
data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"]

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# Identité courante (compte AWS du lab). sts:GetCallerIdentity est toujours
# autorisé ; on s'en sert pour reconstruire l'ARN de LabRole sans appel IAM.
# Rappel : créer un aws_iam_role / aws_iam_instance_profile échouerait
# (AccessDenied) dans le Learner Lab -> on réutilise l'existant.
data "aws_caller_identity" "current" {}

###############################################################################
# Réseau : VPC dédié + sous-réseau public + Internet Gateway
###############################################################################

resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = { Name = "${var.project_name}-vpc" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
  tags   = { Name = "${var.project_name}-igw" }
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = var.public_subnet_cidr
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = true

  tags = { Name = "${var.project_name}-public" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = { Name = "${var.project_name}-public-rt" }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

###############################################################################
# Security Group : principe du moindre privilège
#   - HTTP/HTTPS ouverts à tous (application publique via l'Ingress Traefik)
#   - SSH, API Kubernetes, Grafana, Prometheus : UNIQUEMENT admin_cidr
#   - La CD GitHub Actions ajoute temporairement l'IP du runner pour SSH
###############################################################################

resource "aws_security_group" "k3s" {
  name        = "${var.project_name}-k3s-sg"
  description = "Commerce k3s node"
  vpc_id      = aws_vpc.main.id

  tags = { Name = "${var.project_name}-k3s-sg" }
}

resource "aws_vpc_security_group_ingress_rule" "http" {
  security_group_id = aws_security_group.k3s.id
  description       = "HTTP public (Ingress)"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
}

resource "aws_vpc_security_group_ingress_rule" "https" {
  security_group_id = aws_security_group.k3s.id
  description       = "HTTPS public (Ingress)"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
}

resource "aws_vpc_security_group_ingress_rule" "admin" {
  for_each = {
    ssh        = 22
    kube_api   = 6443
    grafana    = var.grafana_node_port
    prometheus = var.prometheus_node_port
  }

  security_group_id = aws_security_group.k3s.id
  description       = "Admin ${each.key}"
  cidr_ipv4         = var.admin_cidr
  ip_protocol       = "tcp"
  from_port         = each.value
  to_port           = each.value
}

resource "aws_vpc_security_group_egress_rule" "all" {
  security_group_id = aws_security_group.k3s.id
  description       = "Sortie libre (apt, images Docker, Helm charts)"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

###############################################################################
# Instance EC2 : nœud k3s unique (control-plane + worker)
###############################################################################

# Paire de clés dédiée au projet (autorisée dans le Learner Lab), si fournie.
resource "aws_key_pair" "project" {
  count      = var.ssh_public_key == "" ? 0 : 1
  key_name   = "${var.project_name}-key"
  public_key = var.ssh_public_key
}

resource "aws_instance" "k3s" {
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = var.instance_type
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.k3s.id]
  key_name               = var.ssh_public_key == "" ? var.key_name : aws_key_pair.project[0].key_name

  # Réutilisation de LabRole via son instance profile existant.
  iam_instance_profile = var.lab_instance_profile

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_size
    encrypted             = true
    delete_on_termination = true
  }

  # IMDSv2 obligatoire (bonne pratique de sécurité).
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }

  tags = {
    Name = "${var.project_name}-k3s-server"
    Role = "k3s-server"
  }

  lifecycle {
    # Une nouvelle AMI Ubuntu publiée ne doit pas recréer l'instance.
    ignore_changes = [ami]
  }
}

# IP publique FIXE : quand le lab s'arrête, AWS Academy STOPPE l'instance ;
# au redémarrage, sans EIP, l'IP publique changerait (inventaire, kubeconfig
# et certificat TLS de k3s deviendraient faux).
resource "aws_eip" "k3s" {
  domain   = "vpc"
  instance = aws_instance.k3s.id

  tags       = { Name = "${var.project_name}-eip" }
  depends_on = [aws_internet_gateway.main]
}

###############################################################################
# Pont Terraform -> Ansible : inventaire généré automatiquement
###############################################################################

resource "local_file" "ansible_inventory" {
  filename        = "${path.module}/../../ansible/inventory/hosts.ini"
  file_permission = "0644"
  content = templatefile("${path.module}/templates/inventory.tftpl", {
    public_ip            = aws_eip.k3s.public_ip
    private_ip           = aws_instance.k3s.private_ip
    ssh_user             = var.ssh_user
    ssh_private_key_path = var.ssh_private_key_path
    grafana_node_port    = var.grafana_node_port
    prometheus_node_port = var.prometheus_node_port
  })
}
