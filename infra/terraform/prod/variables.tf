variable "project_name" {
  description = "Project slug"
  type        = string
}

variable "region" {
  description = "AWS region"
  type        = string
  default     = "us-east-2"
}

variable "environment" {
  description = "Environment name"
  type        = string
  default     = "prod"
}

variable "domain" {
  description = "Root domain"
  type        = string
}

variable "zone_id" {
  description = "Hosted zone id"
  type        = string
}

variable "org_route53_role_arn" {
  description = "Org route53 role arn"
  type        = string
}

variable "mailchimp_api_key" {
  description = "Mailchimp API key; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "mailchimp_server_prefix" {
  description = "Mailchimp server prefix, e.g. us9; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "mailchimp_general_audience_id" {
  description = "Mailchimp general audience ID; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "mailchimp_presenter_alumni_audience_id" {
  description = "Mailchimp presenter alumni audience ID; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "msgraph_tenant_id" {
  description = "Microsoft Graph tenant ID; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "msgraph_client_id" {
  description = "Microsoft Graph client ID; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "msgraph_client_secret" {
  description = "Microsoft Graph client secret; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "onedrive_drive_id" {
  description = "OneDrive drive ID; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "onedrive_template_path" {
  description = "OneDrive PowerPoint template path; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "onedrive_events_root_path" {
  description = "OneDrive events folder; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "notifications_email_from" {
  description = "From address for notification email; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "slack_bot_token" {
  description = "Slack bot token (xoxb-...); empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "slack_client_id" {
  description = "Slack app client ID; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "slack_client_secret" {
  description = "Slack app client secret; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "slack_signing_secret" {
  description = "Slack app signing secret; empty leaves the parameter unmanaged"
  type        = string
  default     = ""
  sensitive   = true
}

variable "ses_sending_enabled" {
  description = "Send sign-in and notification email through SES; needs SES production access"
  type        = bool
  default     = false
}
