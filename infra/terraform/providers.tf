terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.70"
    }
    local = {
      source  = "hashicorp/local"
      version = "~> 2.5"
    }
  }

  # État local (terraform.tfstate) : suffisant pour un projet académique.
  # Pour un travail en équipe, utiliser un backend S3 (le bucket est autorisé
  # dans le Learner Lab, mais il est supprimé avec le lab).
}

# Le provider lit les identifiants TEMPORAIRES du Learner Lab dans
# ~/.aws/credentials (profil `default` par défaut) :
#   aws_access_key_id, aws_secret_access_key ET aws_session_token.
# Aucun identifiant n'est écrit dans le code.
provider "aws" {
  region  = var.aws_region
  profile = var.aws_profile

  # Tags appliqués automatiquement à TOUTES les ressources : on peut ainsi
  # retrouver (et nettoyer) tout ce que le projet a créé.
  default_tags {
    tags = {
      Project   = var.project_name
      ManagedBy = "terraform"
      Owner     = var.owner
    }
  }
}
