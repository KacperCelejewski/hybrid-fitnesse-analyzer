output "cloudfront_url" {
  description = "Public HTTPS address of the application"
  value       = "https://${aws_cloudfront_distribution.s3_distribution.domain_name}"
}

output "frontend_bucket" {
  description = "S3 bucket for the built frontend"
  value       = aws_s3_bucket.frontend.bucket
}

output "app_instance_id" {
  description = "EC2 instance running the backend and analytics containers"
  value       = aws_instance.app.id
}

output "db_endpoint" {
  description = "RDS PostgreSQL endpoint, reachable only from the instance"
  value       = aws_db_instance.db.address
}
