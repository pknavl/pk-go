# Terraform Infrastructure

Terraform is organized by account scope:

- `bootstrap`: per-account bootstrap baseline (OIDC + deploy role)
- `org`: org-level resources (Route53 management role)
- `dev`: dev account resources
- `prod`: prod account resources
- `main`: shared module used by `dev` and `prod`

## Trust model

- `bootstrap` creates one GitHub OIDC deploy role per account.
- `org` creates the cross-account Route 53 manager role. Its trust policy allows the AWS accounts represented by `trusted_role_arns`; the dev/prod GitHub deploy roles receive identity permissions to assume that specific role.
- A local SSO identity is not automatically authorized to assume the Route 53 role. Local Terraform operations that use the aliased `org` provider require both caller permission and target-role trust. Prefer the GitHub Actions workflow, which uses the configured OIDC roles, rather than broadening interactive-user access.
- GitHub workflows consume role ARNs from repository variables (OIDC-first, no long-lived AWS secrets).

## Execution model

1. Run `scripts/bootstrap-account.sh` per account.
2. Apply `bootstrap` Terraform in each account.
3. Apply `org` Terraform in org account with trusted dev/prod deploy role ARNs.
4. Apply `dev` and `prod` Terraform in env accounts.
5. Use GitHub Actions for ongoing apply/deploy.

Terminology: `bootstrap` is local-only setup. GitHub Actions executes only regular/main workflows.

All root modules lock state with an S3 lockfile (`use_lockfile = true` in `backend.tf`, Terraform 1.11 or newer) and expect the other backend values via `-backend-config`.
