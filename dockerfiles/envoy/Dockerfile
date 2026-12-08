# Copyright 2025 The ChromiumOS Authors
# Use of this source code is governed by a BSD-style license that can be
# found in the LICENSE file.

FROM envoyproxy/envoy:distroless-v1.40-latest

# Match ENVOY_UID=0 in docker-compose*.yaml so Envoy can write to the
# root-owned /var/log/diagnoseme/envoy bind mount on stations.
USER 0

COPY --chmod=644 dockerfiles/envoy/envoy.yaml /etc/envoy/envoy.yaml

WORKDIR /var/log/envoy

CMD ["-c", "/etc/envoy/envoy.yaml"]
