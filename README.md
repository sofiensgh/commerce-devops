# Commerce DevOps — CRUD de gestion de commerce sur AWS Academy Learner Lab

Application de gestion de commerce (catégories, produits, clients, commandes) :
**React/Vite** + **Express** + **PostgreSQL**. Elle est conteneurisée avec **Docker**.
L'infrastructure AWS est créée par **Terraform**, puis le serveur est configuré par **Ansible**.
L'application tourne sur **Kubernetes (k3s)** et se déploie avec **Helm**, derrière un **Ingress**.
Le suivi passe par **Prometheus/Grafana**, et le tout est automatisé par **GitHub Actions**.


## Architecture

```mermaid
flowchart LR
  dev[Développeur] -- git push --> gh[(GitHub)]
  subgraph GHA[GitHub Actions]
    ci[CI : lint, tests, terraform validate,<br/>helm lint, ansible-lint, docker compose]
    img[Build & push images<br/>tags : SHA + latest]
    cd[CD manuelle : workflow_dispatch<br/>env. learner-lab + secrets]
  end
  gh --> ci --> img --> ghcr[(GHCR<br/>ghcr.io/owner/commerce-*)]
  gh -. Run workflow .-> cd
  subgraph AWS[AWS Academy Learner Lab — us-east-1]
    subgraph VPC[VPC 10.20.0.0/16 — Terraform]
      subgraph EC2[EC2 t3.large Ubuntu 24.04 + EIP — LabInstanceProfile/LabRole]
        subgraph K3S[k3s — configuré par Ansible]
          ing[Ingress Traefik :80]
          fe[frontend x2<br/>Nginx + React]
          be[backend x2<br/>Express /api /metrics /health]
          db[(PostgreSQL<br/>StatefulSet + PVC)]
          prom[Prometheus :30900]
          graf[Grafana :30300]
        end
      end
    end
  end
  cd -- "AWS creds + session token<br/>(trouve l'instance, ouvre SSH au runner)" --> EC2
  cd -- "SSH : helm upgrade --install" --> K3S
  ghcr -- pull images --> K3S
  user[Utilisateur] -- http://IP/ --> ing
  ing -- "/" --> fe
  ing -- "/api" --> be --> db
  prom -- "scrape /metrics (ServiceMonitor)" --> be
  graf --> prom
```

Flux : `git push` → **CI** (qualité + images) → **GHCR** → **CD** (manuelle) → **EC2/k3s** → **Ingress** → Frontend / API / PostgreSQL, avec Prometheus + Grafana.

## Arborescence

```
commerce-devops/
├── .github/workflows/
│   ├── ci.yml                  # lint, tests, validations IaC, test d'intégration, images GHCR
│   └── cd.yml                  # déploiement Learner Lab (manuel / auto optionnel)
├── backend/                    # API Express
│   ├── src/
│   │   ├── app.js              # middlewares, /health, /metrics, routes
│   │   ├── server.js           # démarrage, migration, arrêt propre (SIGTERM)
│   │   ├── config.js           # configuration par variables d'environnement
│   │   ├── db.js               # pool PostgreSQL + transactions
│   │   ├── migrate.js          # schéma SQL idempotent + données de démo
│   │   ├── metrics.js          # prom-client : compteurs, histogrammes
│   │   ├── errors.js / validation.js
│   │   └── routes/             # categories, products, customers, orders, stats
│   ├── tests/app.test.js       # Jest + Supertest (DB simulée)
│   ├── Dockerfile              # multi-stage, non-root, tini
│   └── package.json / package-lock.json / eslint.config.js / .env.example
├── frontend/                   # React + Vite
│   ├── src/ (App.jsx, api.js, format.js, components/CrudPage.jsx, pages/*.jsx)
│   ├── nginx.conf.template     # Nginx : SPA + proxy /api (BACKEND_URL)
│   ├── Dockerfile              # multi-stage : build Vite -> nginx-unprivileged
│   └── package.json / package-lock.json / vite.config.js / eslint.config.js
├── docker-compose.yml          # validation locale (+ profil monitoring)
├── infra/terraform/            # providers, variables, main, outputs, templates/inventory.tftpl
├── ansible/
│   ├── ansible.cfg / requirements.yml / .ansible-lint
│   ├── inventory/              # hosts.ini GÉNÉRÉ par Terraform + group_vars/all.yml
│   ├── playbooks/              # site.yml (nœud) + monitoring.yml (Prometheus/Grafana)
│   └── roles/                  # common, docker, k3s, helm
├── helm/commerce/              # chart : Deployments, Services, StatefulSet, ConfigMap,
│   │                           # Secret, Ingress, ServiceMonitor, dashboard Grafana
│   └── dashboards/commerce.json
├── monitoring/
│   ├── kube-prometheus-stack-values.yaml
│   └── local/                  # Prometheus + Grafana pour docker-compose
├── scripts/                    # lab-up.sh, lab-down.sh, deploy.sh, update-github-aws-secrets.sh
└── Makefile
```

## Démarrage rapide

```bash
# 1. Local (Docker Desktop)
docker compose --profile monitoring up -d --build
#   App http://localhost:8080 · API http://localhost:3000/api/health
#   Prometheus http://localhost:9090 · Grafana http://localhost:3001 (admin/admin)

# 2. AWS Learner Lab (WSL/Linux, lab démarré, ~/.aws/credentials à jour)
cp infra/terraform/terraform.tfvars.example infra/terraform/terraform.tfvars   # mettre admin_cidr
export GRAFANA_ADMIN_PASSWORD='MotDePasseFort!'
bash scripts/lab-up.sh

# 3. Déploiement : GitHub > Actions > CD > Run workflow
# 4. FIN DE SESSION
bash scripts/lab-down.sh
```

## Dépannage

| Problème | Cause | Solution |
|---|---|---|
| AWS répond `ExpiredToken` | Les clés du Learner Lab sont temporaires (environ 4 h) | Cliquer sur Start Lab, recopier les 3 identifiants du jour avec `aws configure` (et `aws configure set aws_session_token <token>`), puis relancer `.\scripts\demo-start.ps1` |
| Un pod reste en `Pending` | Le serveur n'a plus assez de CPU/RAM, ou le volume (PVC) n'est pas encore prêt | `kubectl -n commerce describe pod <nom-du-pod>` et lire la partie « Events » |
| Docker Compose affiche `port is already allocated` | Un autre programme utilise déjà le port (8080, 3000, 5432...) | Arrêter ce programme, ou `docker compose down` si c'est une ancienne stack du projet, puis relancer |
| Grafana (port 30300) ne s'ouvre pas | Le pare-feu AWS n'autorise qu'une seule IP, et la vôtre a changé | Relancer `.\scripts\demo-start.ps1`, qui ajoute la nouvelle IP au Security Group |

## API REST

| Méthode | Route | Description |
|---|---|---|
| GET/POST | `/api/categories` | Lister / créer |
| GET/PUT/DELETE | `/api/categories/:id` | Lire / modifier / supprimer |
| GET/POST | `/api/products?search=&category_id=` | Lister (filtres) / créer |
| GET/PUT/DELETE | `/api/products/:id` | |
| GET/POST | `/api/customers?search=` | |
| GET/PUT/DELETE | `/api/customers/:id` | 409 si le client a des commandes |
| GET/POST | `/api/orders?status=&customer_id=` | Création transactionnelle (contrôle du stock) |
| GET/PUT/DELETE | `/api/orders/:id` | PUT = changement de statut ; annulation/suppression = stock restitué |
| GET | `/api/stats` | Indicateurs du tableau de bord |
| GET | `/health/live` | Liveness (processus vivant) |
| GET | `/health`, `/api/health` | Readiness (base joignable) |
| GET | `/metrics` | Métriques Prometheus (non exposé par l'Ingress) |
