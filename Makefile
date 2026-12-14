# Raccourcis (à lancer depuis WSL / Linux / macOS)
.PHONY: help test local-up local-down tf-init tf-plan tf-apply ansible monitoring lab-up lab-down deploy lint-iac

help:
	@grep -E '^[a-z-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-12s %s\n", $$1, $$2}'

test: ## Lint + tests backend et frontend
	cd backend && npm ci && npm run lint && npm test
	cd frontend && npm ci && npm run lint && npm test && npm run build

local-up: ## Stack locale complète (app + Prometheus + Grafana)
	docker compose --profile monitoring up -d --build

local-down: ## Arrête la stack locale et supprime les volumes
	docker compose --profile monitoring down -v

tf-init: ## terraform init
	cd infra/terraform && terraform init

tf-plan: ## terraform plan
	cd infra/terraform && terraform plan

tf-apply: ## terraform apply (crée VPC, SG, EC2, EIP + inventaire Ansible)
	cd infra/terraform && terraform apply

ansible: ## Configure le nœud (Docker, k3s, Helm)
	cd ansible && ansible-galaxy collection install -r requirements.yml && ansible-playbook playbooks/site.yml

monitoring: ## Installe kube-prometheus-stack
	cd ansible && ansible-playbook playbooks/monitoring.yml

lab-up: ## Terraform + Ansible + monitoring en une commande
	bash scripts/lab-up.sh

lab-down: ## terraform destroy (FIN DE SESSION)
	bash scripts/lab-down.sh

deploy: ## Déploiement manuel (HOST, REGISTRY, IMAGE_TAG, DB_PASSWORD requis)
	SSH_KEY=$${SSH_KEY:-$$HOME/.ssh/labsuser.pem} bash scripts/deploy.sh

lint-iac: ## Validation locale Terraform / Helm / Ansible
	cd infra/terraform && terraform fmt -check -recursive && terraform init -backend=false -input=false >/dev/null && terraform validate
	helm lint helm/commerce --strict
	cd ansible && ansible-lint
