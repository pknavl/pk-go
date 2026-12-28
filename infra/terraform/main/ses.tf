# Sending identity for the domain, used by Cognito and by notification email.
# Each account signs with its own DKIM keys, so dev and prod can both verify the
# same domain. The domain's existing SPF and DMARC records are left alone: mail
# passes DMARC through DKIM and the per-stage MAIL FROM subdomain.

locals {
  mail_from_domain = "${local.is_prod ? "bounce" : "bounce-dev"}.${var.domain}"
  sender_address = nonsensitive(
    var.notifications_email_from != "" ? var.notifications_email_from : "no-reply@${var.domain}"
  )
}

resource "aws_sesv2_email_identity" "domain" {
  email_identity = var.domain
}

resource "aws_route53_record" "ses_dkim" {
  provider = aws.org
  count    = 3

  zone_id = local.zone_id
  name    = "${aws_sesv2_email_identity.domain.dkim_signing_attributes[0].tokens[count.index]}._domainkey.${var.domain}"
  type    = "CNAME"
  ttl     = 300
  records = ["${aws_sesv2_email_identity.domain.dkim_signing_attributes[0].tokens[count.index]}.dkim.amazonses.com"]
}

resource "aws_route53_record" "ses_mail_from_mx" {
  provider = aws.org

  zone_id = local.zone_id
  name    = local.mail_from_domain
  type    = "MX"
  ttl     = 300
  records = ["10 feedback-smtp.${var.region}.amazonses.com"]
}

resource "aws_route53_record" "ses_mail_from_spf" {
  provider = aws.org

  zone_id = local.zone_id
  name    = local.mail_from_domain
  type    = "TXT"
  ttl     = 300
  records = ["v=spf1 include:amazonses.com ~all"]
}

resource "aws_sesv2_email_identity_mail_from_attributes" "domain" {
  email_identity         = aws_sesv2_email_identity.domain.email_identity
  mail_from_domain       = local.mail_from_domain
  behavior_on_mx_failure = "USE_DEFAULT_VALUE"

  depends_on = [aws_route53_record.ses_mail_from_mx]
}
