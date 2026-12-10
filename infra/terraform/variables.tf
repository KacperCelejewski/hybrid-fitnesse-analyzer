variable "instance_type" {
  description = "EC2 instance type for the backend and analytics containers"
  type        = string
  default     = "t3.small"
}

variable "db_instance_class" {
  description = "RDS instance class"
  type        = string
  default     = "db.t4g.micro"
}

variable "db_username" {
  description = "Master user of the PostgreSQL database"
  type        = string
  default     = "loadpace"
}

variable "db_password" {
  description = "Master password of the PostgreSQL database"
  type        = string
  sensitive   = true
}

variable "jwt_secret" {
  description = "Base64-encoded key used to sign JWT tokens"
  type        = string
  sensitive   = true
}

variable "repo_url" {
  description = "Git repository cloned on the instance"
  type        = string
  default     = "https://github.com/KacperCelejewski/hybrid-fitnesse-analyzer.git"
}

variable "app_ref" {
  description = "Branch or tag deployed on the instance"
  type        = string
  default     = "main"
}
