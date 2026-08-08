variable "project_name" {
  description = "Project slug"
  type        = string
}

variable "region" {
  description = "AWS region"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "domain" {
  description = "Root domain"
  type        = string
}

variable "zone_id" {
  description = "Route53 hosted zone id in org account"
  type        = string
}

variable "org_route53_role_arn" {
  description = "Org route53 role arn"
  type        = string
}

variable "cognito_ses_source_arn" {
  description = "Verified SES identity arn used by Cognito to send sign-in emails; empty uses the default Cognito sender"
  type        = string
  default     = ""
}

variable "cognito_from_email_address" {
  description = "From address for Cognito emails; required when cognito_ses_source_arn is set"
  type        = string
  default     = ""
}
