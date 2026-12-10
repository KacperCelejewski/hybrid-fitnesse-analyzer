# The instance reads secrets at boot, so they are not stored in its user data.
resource "aws_ssm_parameter" "db_password" {
  name  = "/loadpace/db-password"
  type  = "SecureString"
  value = var.db_password
}

resource "aws_ssm_parameter" "jwt_secret" {
  name  = "/loadpace/jwt-secret"
  type  = "SecureString"
  value = var.jwt_secret
}
