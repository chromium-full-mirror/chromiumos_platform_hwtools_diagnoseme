# Copyright 2025 The ChromiumOS Authors
# Use of this source code is governed by a BSD-style license that can be
# found in the LICENSE file.

FROM envoyproxy/envoy:distroless-v1.40-latest AS envoy

# Move the Envoy binary onto Google's daily-rebuilt Debian 13 distroless
# base (the same base variant upstream uses) so Debian glibc/ca-certificates
# security updates do not wait on Envoy's release cadence.
FROM gcr.io/distroless/base-nossl-debian13:latest

# Match ENVOY_UID=0 in docker-compose*.yaml so Envoy can write to the
# root-owned /var/log/diagnoseme/envoy bind mount on stations.
USER 0

COPY --from=envoy --chown=0:0 --chmod=755 /usr/local/bin/envoy /usr/local/bin/envoy
# Ensure /etc/envoy is created with 0755 (under BuildKit, COPY --chmod=644
# otherwise creates missing parent directories as 0644 without +x).
WORKDIR /etc/envoy
COPY --chown=0:0 --chmod=644 dockerfiles/envoy/envoy.yaml /etc/envoy/envoy.yaml

WORKDIR /var/log/envoy

ENTRYPOINT ["/usr/local/bin/envoy"]
CMD ["-c", "/etc/envoy/envoy.yaml"]
