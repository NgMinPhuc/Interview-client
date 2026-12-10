#!/usr/bin/env bash
# Copy the shared gRPC contract from Interview-proto into proto/shared/.
# Usage: scripts/sync-proto.sh [<ref>]   (ref = 40-char sha, tag or branch; default: pinned in SOURCE)
# Source: ../Interview-proto when present, else `gh repo clone` (the repo is private).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="${ROOT_DIR}/proto/shared"
PROTO_DIR="${INTERVIEW_PROTO_DIR:-${ROOT_DIR}/../Interview-proto}"
REPO_SLUG="NgMinPhuc/Interview-proto"

# Whole dirs are copied; ai/ is limited to the admin service and its import.
DIRS=(proto/common proto/identity proto/interview proto/cv)
FILES=(proto/ai/admin_service.proto proto/ai/session_state.proto)

REF="${1:-}"
if [ -z "${REF}" ] && [ -f "${TARGET_DIR}/SOURCE" ]; then
  REF="$(sed -n 's/^sha=//p' "${TARGET_DIR}/SOURCE")"
fi
if [ -z "${REF}" ]; then
  echo "Usage: $0 <interview-proto-ref>" >&2
  exit 1
fi

CLEANUP_DIR=""
trap '[ -z "${CLEANUP_DIR}" ] || rm -rf "${CLEANUP_DIR}"' EXIT

if [ -d "${PROTO_DIR}/.git" ] && git -C "${PROTO_DIR}" rev-parse --verify --quiet "${REF}^{commit}" >/dev/null; then
  REPO="${PROTO_DIR}"
  echo "Syncing from local ${PROTO_DIR} @ ${REF}"
else
  CLEANUP_DIR="$(mktemp -d)"
  REPO="${CLEANUP_DIR}/repo"
  echo "Syncing from GitHub ${REPO_SLUG} @ ${REF}"
  gh repo clone "${REPO_SLUG}" "${REPO}" -- --quiet
fi

SHA="$(git -C "${REPO}" rev-parse --verify "${REF}^{commit}")"

rm -rf "${TARGET_DIR}"
mkdir -p "${TARGET_DIR}"
git -C "${REPO}" archive "${SHA}" "${DIRS[@]}" "${FILES[@]}" | tar -x -C "${TARGET_DIR}" --strip-components=1

printf 'ref=%s\nsha=%s\nrepo=%s\n' "${REF}" "${SHA}" "${REPO_SLUG}" > "${TARGET_DIR}/SOURCE"
echo "Synced to ${TARGET_DIR} (sha=${SHA})"
