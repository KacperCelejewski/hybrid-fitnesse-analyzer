data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}

data "aws_ec2_managed_prefix_list" "cloudfront" {
  name = "com.amazonaws.global.cloudfront.origin-facing"
}

# The backend port is reachable only from CloudFront edge servers.
resource "aws_security_group" "app" {
  name        = "loadpace-app"
  description = "LoadPace backend reachable only from CloudFront"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description     = "Backend API from CloudFront"
    from_port       = 8080
    to_port         = 8080
    protocol        = "tcp"
    prefix_list_ids = [data.aws_ec2_managed_prefix_list.cloudfront.id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "db" {
  name        = "loadpace-db"
  description = "PostgreSQL reachable only from the application instance"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description     = "PostgreSQL from the application instance"
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.app.id]
  }
}
