module "main" {
  source = "../main"

  project_name         = var.project_name
  region               = var.region
  environment          = var.environment
  domain               = var.domain
  zone_id              = var.zone_id
  org_route53_role_arn = var.org_route53_role_arn

  mailchimp_api_key                      = var.mailchimp_api_key
  mailchimp_server_prefix                = var.mailchimp_server_prefix
  mailchimp_general_audience_id          = var.mailchimp_general_audience_id
  mailchimp_presenter_alumni_audience_id = var.mailchimp_presenter_alumni_audience_id
  msgraph_tenant_id                      = var.msgraph_tenant_id
  msgraph_client_id                      = var.msgraph_client_id
  msgraph_client_secret                  = var.msgraph_client_secret
  onedrive_drive_id                      = var.onedrive_drive_id
  onedrive_template_path                 = var.onedrive_template_path
  onedrive_events_root_path              = var.onedrive_events_root_path
  notifications_email_from               = var.notifications_email_from
  slack_bot_token                        = var.slack_bot_token
  slack_client_id                        = var.slack_client_id
  slack_client_secret                    = var.slack_client_secret
  slack_signing_secret                   = var.slack_signing_secret

  ses_sending_enabled = var.ses_sending_enabled
}
