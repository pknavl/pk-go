locals {
  # The public website: the domain itself in prod, dev.<domain> otherwise.
  site_domain_name    = var.environment == "prod" ? var.domain : "dev.${var.domain}"
  app_subdomain       = var.environment == "prod" ? "app" : "app-dev"
  app_domain_name     = "${local.app_subdomain}.${var.domain}"
  api_subdomain       = var.environment == "prod" ? "api" : "api-dev"
  api_domain_name     = "${local.api_subdomain}.${var.domain}"
  app_api_subdomain   = var.environment == "prod" ? "app-api" : "app-api-dev"
  app_api_domain_name = "${local.app_api_subdomain}.${var.domain}"
  app_ws_subdomain    = var.environment == "prod" ? "app-ws" : "app-ws-dev"
  app_ws_domain_name  = "${local.app_ws_subdomain}.${var.domain}"
  zone_id             = var.zone_id
  cloudfront_alias    = "Z2FDTNDATAQYW2"
  is_prod             = var.environment == "prod"
  cloudfront_certificate_domains = compact([
    local.app_domain_name,
    local.site_domain_name
  ])
  apigw_certificate_domains = compact([
    local.app_api_domain_name,
    local.app_ws_domain_name,
    local.api_domain_name
  ])
}

resource "aws_acm_certificate" "cloudfront" {
  provider = aws.us-east-1

  domain_name               = local.cloudfront_certificate_domains[0]
  subject_alternative_names = slice(local.cloudfront_certificate_domains, 1, length(local.cloudfront_certificate_domains))
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "cloudfront_cert_validation" {
  provider = aws.org

  for_each = {
    for dvo in aws_acm_certificate.cloudfront.domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      record = dvo.resource_record_value
    }
  }

  allow_overwrite = true
  zone_id         = local.zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = 60
  records         = [each.value.record]
}

resource "aws_acm_certificate_validation" "cloudfront" {
  provider = aws.us-east-1

  certificate_arn         = aws_acm_certificate.cloudfront.arn
  validation_record_fqdns = [for record in aws_route53_record.cloudfront_cert_validation : record.fqdn]
}

resource "aws_acm_certificate" "apigw" {
  provider = aws

  domain_name               = local.apigw_certificate_domains[0]
  subject_alternative_names = slice(local.apigw_certificate_domains, 1, length(local.apigw_certificate_domains))
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "apigw_cert_validation" {
  provider = aws.org

  for_each = {
    for dvo in aws_acm_certificate.apigw.domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      record = dvo.resource_record_value
    }
  }

  allow_overwrite = true
  zone_id         = local.zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = 60
  records         = [each.value.record]
}

resource "aws_acm_certificate_validation" "apigw" {
  provider = aws

  certificate_arn         = aws_acm_certificate.apigw.arn
  validation_record_fqdns = [for record in aws_route53_record.apigw_cert_validation : record.fqdn]
}

resource "aws_s3_bucket" "apex" {
  bucket = local.site_domain_name
}

resource "aws_s3_bucket_versioning" "apex" {
  bucket = aws_s3_bucket.apex.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "apex" {
  bucket = aws_s3_bucket.apex.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "apex" {
  bucket = aws_s3_bucket.apex.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket" "app" {
  bucket = local.app_domain_name
}

resource "aws_s3_bucket" "presenter_uploads" {
  bucket = "${var.project_name}-${var.environment}-presenter-uploads"
}

resource "aws_s3_bucket_versioning" "app" {
  bucket = aws_s3_bucket.app.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_versioning" "presenter_uploads" {
  bucket = aws_s3_bucket.presenter_uploads.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "app" {
  bucket = aws_s3_bucket.app.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "presenter_uploads" {
  bucket = aws_s3_bucket.presenter_uploads.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "app" {
  bucket = aws_s3_bucket.app.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_public_access_block" "presenter_uploads" {
  bucket = aws_s3_bucket.presenter_uploads.id

  block_public_acls       = true
  block_public_policy     = false
  ignore_public_acls      = true
  restrict_public_buckets = false
}

# Only objects under public/ (headshots, posters, sponsor logos, page images)
# are anonymously readable. Private objects (receipts, presentation files)
# live under private/ and are served via short-lived presigned GET URLs from
# the app API.
data "aws_iam_policy_document" "presenter_uploads_public_read" {
  statement {
    effect = "Allow"
    actions = [
      "s3:GetObject"
    ]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    resources = [
      "${aws_s3_bucket.presenter_uploads.arn}/public/*"
    ]
  }
}

resource "aws_s3_bucket_policy" "presenter_uploads" {
  bucket = aws_s3_bucket.presenter_uploads.id
  policy = data.aws_iam_policy_document.presenter_uploads_public_read.json

  # A new bucket blocks public policies until the access block above has been applied.
  depends_on = [aws_s3_bucket_public_access_block.presenter_uploads]
}

# The browser uploads directly to S3 with presigned PUT URLs from the app,
# so the bucket must allow cross-origin PUTs from the app origin (plus the
# local dev server outside prod).
resource "aws_s3_bucket_cors_configuration" "presenter_uploads" {
  bucket = aws_s3_bucket.presenter_uploads.id

  cors_rule {
    allowed_methods = ["PUT"]
    allowed_origins = compact([
      "https://${local.app_domain_name}",
      local.is_prod ? "" : "http://localhost:5173"
    ])
    allowed_headers = ["content-type"]
    max_age_seconds = 3600
  }
}

resource "aws_cloudfront_origin_access_control" "apex" {
  provider = aws.us-east-1

  name                              = "${var.project_name}-${var.environment}-apex-oac"
  description                       = "OAC for ${local.site_domain_name}"
  origin_access_control_origin_type = "s3"
  signing_protocol                  = "sigv4"
  signing_behavior                  = "always"
}

resource "aws_cloudfront_origin_access_control" "app" {
  provider = aws.us-east-1

  name                              = "${var.project_name}-${var.environment}-app-oac"
  description                       = "OAC for ${local.app_domain_name}"
  origin_access_control_origin_type = "s3"
  signing_protocol                  = "sigv4"
  signing_behavior                  = "always"
}

# Keeps the preview copies of the website out of search results.
resource "aws_cloudfront_response_headers_policy" "no_index" {
  provider = aws.us-east-1

  count = local.is_prod ? 0 : 1

  name = "${var.project_name}-${var.environment}-no-index"

  custom_headers_config {
    items {
      header   = "X-Robots-Tag"
      value    = "noindex, nofollow"
      override = true
    }
  }
}

# The website's redirects. The app writes the store; the function answers from it.
resource "aws_cloudfront_key_value_store" "redirects" {
  provider = aws.us-east-1

  name    = "${var.project_name}-${var.environment}-redirects"
  comment = "Redirects for ${local.site_domain_name}"
}

resource "aws_cloudfront_function" "redirects" {
  provider = aws.us-east-1

  name                         = "${var.project_name}-${var.environment}-redirects"
  runtime                      = "cloudfront-js-2.0"
  publish                      = true
  code                         = file("${path.module}/redirects.js")
  key_value_store_associations = [aws_cloudfront_key_value_store.redirects.arn]
}

resource "aws_cloudfront_distribution" "apex" {
  provider = aws.us-east-1

  enabled             = true
  aliases             = [local.site_domain_name]
  default_root_object = "index.html"

  origin {
    domain_name              = aws_s3_bucket.apex.bucket_regional_domain_name
    origin_id                = "apex-origin"
    origin_access_control_id = aws_cloudfront_origin_access_control.apex.id
  }

  default_cache_behavior {
    allowed_methods  = ["GET", "HEAD"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = "apex-origin"

    forwarded_values {
      query_string = false
      cookies {
        forward = "none"
      }
    }

    viewer_protocol_policy     = "redirect-to-https"
    response_headers_policy_id = local.is_prod ? null : aws_cloudfront_response_headers_policy.no_index[0].id
    min_ttl                    = 0
    default_ttl                = 86400
    max_ttl                    = 31536000

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.redirects.arn
    }
  }

  # The website routes by path, so an address with no file behind it gets the app.
  dynamic "custom_error_response" {
    for_each = [403, 404]

    content {
      error_code            = custom_error_response.value
      response_code         = 200
      response_page_path    = "/index.html"
      error_caching_min_ttl = 0
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn = aws_acm_certificate.cloudfront.arn
    ssl_support_method  = "sni-only"
  }

  depends_on = [
    aws_acm_certificate_validation.cloudfront
  ]
}

resource "aws_cloudfront_distribution" "app" {
  provider = aws.us-east-1

  enabled             = true
  aliases             = [local.app_domain_name]
  default_root_object = "index.html"

  origin {
    domain_name              = aws_s3_bucket.app.bucket_regional_domain_name
    origin_id                = "app-origin"
    origin_access_control_id = aws_cloudfront_origin_access_control.app.id
  }

  default_cache_behavior {
    allowed_methods  = ["GET", "HEAD"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = "app-origin"

    forwarded_values {
      query_string = false
      cookies {
        forward = "none"
      }
    }

    viewer_protocol_policy = "redirect-to-https"
    min_ttl                = 0
    default_ttl            = 86400
    max_ttl                = 31536000
  }

  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn = aws_acm_certificate.cloudfront.arn
    ssl_support_method  = "sni-only"
  }

  depends_on = [
    aws_acm_certificate_validation.cloudfront
  ]
}

data "aws_iam_policy_document" "apex_bucket_policy" {
  statement {
    effect = "Allow"
    actions = [
      "s3:GetObject"
    ]

    resources = [
      "${aws_s3_bucket.apex.arn}/*"
    ]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.apex.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "apex" {
  bucket = aws_s3_bucket.apex.id
  policy = data.aws_iam_policy_document.apex_bucket_policy.json
}

data "aws_iam_policy_document" "app_bucket_policy" {
  statement {
    effect = "Allow"
    actions = [
      "s3:GetObject"
    ]

    resources = [
      "${aws_s3_bucket.app.arn}/*"
    ]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.app.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "app" {
  bucket = aws_s3_bucket.app.id
  policy = data.aws_iam_policy_document.app_bucket_policy.json
}

resource "aws_route53_record" "apex_alias" {
  provider = aws.org

  # Prod stays off until the new site replaces SquareSpace; to go live, set this to 1.
  count = local.is_prod ? 0 : 1

  zone_id = local.zone_id
  name    = local.site_domain_name
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.apex.domain_name
    zone_id                = local.cloudfront_alias
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "app_alias" {
  provider = aws.org

  zone_id = local.zone_id
  name    = local.app_domain_name
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.app.domain_name
    zone_id                = local.cloudfront_alias
    evaluate_target_health = false
  }
}

resource "aws_cognito_user_pool" "main" {
  name = "${var.project_name}-${var.environment}-user-pool"

  auto_verified_attributes = ["email"]
  username_attributes      = ["email"]

  # A changed sign-in email keeps the old address working until the new one is verified.
  user_attribute_update_settings {
    attributes_require_verification_before_update = ["email"]
  }

  # Choice-based auth (ALLOW_USER_AUTH) and the EMAIL_OTP first auth factor
  # below are only available on the Essentials feature plan or higher, so the
  # tier is pinned explicitly rather than left to the provider default.
  user_pool_tier = "ESSENTIALS"

  # Everyone is invited without a password and signs in with an emailed code, so one
  # invitation suits all. The AWS provider still insists on {####}, the password, so
  # invitation.html holds it in a comment where nobody sees it.
  admin_create_user_config {
    allow_admin_create_user_only = true

    invite_message_template {
      email_subject = "Welcome to PK GO, PechaKucha Night Asheville"
      email_message = templatefile("${path.module}/email/invitation.html", {
        app_url = "https://${local.app_domain_name}"
      })
      # Never sent, as invitations go by email, but the API rejects an empty one and the
      # provider wants both placeholders.
      sms_message = "PK GO: sign in at https://${local.app_domain_name} as {username}. {####}"
    }
  }

  # Password resets and new email addresses.
  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "Your PK GO code"
    email_message = templatefile("${path.module}/email/code.html", {
      app_url = "https://${local.app_domain_name}"
    })
  }

  sign_in_policy {
    allowed_first_auth_factors = ["PASSWORD", "EMAIL_OTP"]
  }

  # Cognito's built-in sender is capped at ~50 emails a day, and AWS documents
  # that email one-time codes need SES.
  # Switch this on only once the account has SES production access, because the
  # SES sandbox delivers to verified addresses alone.
  dynamic "email_configuration" {
    for_each = var.ses_sending_enabled ? [1] : []

    content {
      email_sending_account = "DEVELOPER"
      source_arn            = aws_sesv2_email_identity.domain.arn
      from_email_address    = local.sender_address
    }
  }

  password_policy {
    minimum_length                   = 8
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = false
    temporary_password_validity_days = 30
  }
}

resource "aws_cognito_user_pool_client" "app" {
  name         = "${var.project_name}-${var.environment}-app-client"
  user_pool_id = aws_cognito_user_pool.main.id

  explicit_auth_flows = [
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
    "ALLOW_USER_PASSWORD_AUTH",
    "ALLOW_USER_AUTH"
  ]

  generate_secret = false

  # Unknown addresses get the same answers as wrong passwords.
  prevent_user_existence_errors = "ENABLED"
}

resource "aws_cognito_user_group" "admin" {
  user_pool_id = aws_cognito_user_pool.main.id
  name         = "admin"
  description  = "Admin role"
}

resource "aws_cognito_user_group" "organizer" {
  user_pool_id = aws_cognito_user_pool.main.id
  name         = "organizer"
  description  = "Organizer role"
}

resource "aws_cognito_user_group" "presenter" {
  user_pool_id = aws_cognito_user_pool.main.id
  name         = "presenter"
  description  = "Presenter role"
}

resource "aws_cognito_user_group" "emcee" {
  user_pool_id = aws_cognito_user_pool.main.id
  name         = "emcee"
  description  = "Emcee role"
}

resource "aws_cognito_user_group" "volunteer" {
  user_pool_id = aws_cognito_user_pool.main.id
  name         = "volunteer"
  description  = "Volunteer role"
}

resource "aws_ssm_parameter" "cognito_pool_id" {
  name  = "/${var.project_name}/${var.environment}/cognito/user-pool-id"
  type  = "String"
  value = aws_cognito_user_pool.main.id
}

resource "aws_ssm_parameter" "cognito_client_id" {
  name  = "/${var.project_name}/${var.environment}/cognito/app-client-id"
  type  = "String"
  value = aws_cognito_user_pool_client.app.id
}

resource "aws_ssm_parameter" "apigw_cert_arn" {
  name  = "/${var.project_name}/${var.environment}/acm/apigw-certificate-arn"
  type  = "String"
  value = aws_acm_certificate.apigw.arn
}

resource "aws_ssm_parameter" "cloudfront_cert_arn" {
  name  = "/${var.project_name}/${var.environment}/acm/cloudfront-certificate-arn"
  type  = "String"
  value = aws_acm_certificate.cloudfront.arn
}

resource "aws_ssm_parameter" "frontend_apex_bucket" {
  name  = "/${var.project_name}/${var.environment}/frontend/apex-bucket"
  type  = "String"
  value = aws_s3_bucket.apex.bucket
}

resource "aws_ssm_parameter" "frontend_redirects_kvs_arn" {
  name  = "/${var.project_name}/${var.environment}/frontend/redirects-kvs-arn"
  type  = "String"
  value = aws_cloudfront_key_value_store.redirects.arn
}

resource "aws_ssm_parameter" "frontend_app_bucket" {
  name  = "/${var.project_name}/${var.environment}/frontend/app-bucket"
  type  = "String"
  value = aws_s3_bucket.app.bucket
}

resource "aws_ssm_parameter" "presenter_uploads_bucket" {
  name  = "/${var.project_name}/${var.environment}/app/presenter-uploads-bucket"
  type  = "String"
  value = aws_s3_bucket.presenter_uploads.bucket
}

resource "aws_ssm_parameter" "frontend_apex_distribution_id" {
  name  = "/${var.project_name}/${var.environment}/frontend/apex-distribution-id"
  type  = "String"
  value = aws_cloudfront_distribution.apex.id
}

resource "aws_ssm_parameter" "frontend_app_distribution_id" {
  name  = "/${var.project_name}/${var.environment}/frontend/app-distribution-id"
  type  = "String"
  value = aws_cloudfront_distribution.app.id
}
