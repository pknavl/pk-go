#!/usr/bin/env bash
# Permanently deletes every file in the dev uploads bucket, old versions included. For after the
# dev stacks are removed, when no record points to any of them. A dry run unless --apply is given.
set -euo pipefail

usage() {
  echo "Usage: $0 --expected-account-id <id> [--apply]" >&2
  exit 1
}

# Fixed on purpose: there is no way to point this at prod.
bucket="pk-go-dev-presenter-uploads"
account=""
apply=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --expected-account-id) account="${2:-}"; shift 2 || usage ;;
    --apply) apply=true; shift ;;
    *) usage ;;
  esac
done
[[ "$account" =~ ^[0-9]{12}$ ]] || usage

caller=$(aws sts get-caller-identity --query Account --output text)
if [[ "$caller" != "$account" ]]; then
  echo "These credentials are for account $caller, not $account." >&2
  exit 1
fi

count() {
  aws s3api list-object-versions --bucket "$bucket" --output json \
    --query 'length([Versions, DeleteMarkers][?@ != `null`][])'
}

total=$(count)
echo "$bucket holds $total file versions and delete markers."
if [[ "$apply" != true ]]; then
  echo "Nothing was deleted. Rerun with --apply to delete them all, for good."
  exit 0
fi

batch=$(mktemp)
trap 'rm -f "$batch"' EXIT
# A page holds no more than one delete request takes.
while [[ "$total" != 0 ]]; do
  aws s3api list-object-versions --bucket "$bucket" --max-keys 1000 --no-paginate --output json \
    --query '{Objects: [Versions, DeleteMarkers][?@ != `null`][][].{Key: Key, VersionId: VersionId}, Quiet: `true`}' \
    >"$batch"
  errors=$(aws s3api delete-objects --bucket "$bucket" --delete "file://$batch" \
    --query 'length(Errors || `[]`)' --output text)
  if [[ -n "$errors" && "$errors" != 0 && "$errors" != None ]]; then
    echo "$errors files were not deleted." >&2
    exit 1
  fi
  total=$(count)
done
echo "Emptied."
