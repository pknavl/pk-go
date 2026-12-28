# Integration settings come from GitHub secrets. They are written with
# a write-only argument, so they are not kept in Terraform state. A parameter
# exists only while its secret is set, because the services treat any value as
# configured.
locals {
  # Parameter name, below the project and stage, to value.
  integration_values = {
    "integrations/mailchimp/api-key"                      = var.mailchimp_api_key
    "integrations/mailchimp/server-prefix"                = var.mailchimp_server_prefix
    "integrations/mailchimp/general-audience-id"          = var.mailchimp_general_audience_id
    "integrations/mailchimp/presenter-alumni-audience-id" = var.mailchimp_presenter_alumni_audience_id
    "integrations/msgraph/tenant-id"                      = var.msgraph_tenant_id
    "integrations/msgraph/client-id"                      = var.msgraph_client_id
    "integrations/msgraph/client-secret"                  = var.msgraph_client_secret
    "integrations/onedrive/drive-id"                      = var.onedrive_drive_id
    "integrations/onedrive/template-path"                 = var.onedrive_template_path
    "integrations/onedrive/events-root-path"              = var.onedrive_events_root_path
    "notifications/email-from"                            = var.ses_sending_enabled ? local.sender_address : var.notifications_email_from
    "integrations/slack/bot-token"                        = var.slack_bot_token
    "integrations/slack/client-id"                        = var.slack_client_id
    "integrations/slack/client-secret"                    = var.slack_client_secret
    "integrations/slack/signing-secret"                   = var.slack_signing_secret
  }
}

resource "aws_ssm_parameter" "integration" {
  for_each = toset([for name, value in local.integration_values : name if nonsensitive(value != "")])

  name     = "/${var.project_name}/${var.environment}/${each.key}"
  type     = "SecureString"
  value_wo = local.integration_values[each.key]
  # Terraform cannot see a write-only value change, so a fingerprint tells it to.
  value_wo_version = nonsensitive(parseint(substr(sha256(local.integration_values[each.key]), 0, 8), 16))
  # Takes over a parameter that was first created by hand.
  overwrite = true
}
