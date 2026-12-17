# Compilation service of the Arduino simulator: a small HTTP server in front of
# arduino-cli. Versions are pinned: together they decide the binary produced for
# a sketch, and they are part of the cache key on the application server.
FROM golang:1.25-alpine AS builder
WORKDIR /src
COPY go.mod *.go ./
RUN CGO_ENABLED=0 go build -o /arduino-compiler .

FROM debian:bookworm-slim

ARG ARDUINO_CLI_VERSION=1.6.0
ARG AVR_CORE_VERSION=1.8.6
ARG SERVO_VERSION=1.2.2
ARG TARGETARCH

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*

RUN case "${TARGETARCH}" in \
      arm64) CLI_ARCH=ARM64 ;; \
      *) CLI_ARCH=64bit ;; \
    esac \
 && curl -fsSL "https://github.com/arduino/arduino-cli/releases/download/v${ARDUINO_CLI_VERSION}/arduino-cli_${ARDUINO_CLI_VERSION}_Linux_${CLI_ARCH}.tar.gz" \
    | tar -xz -C /usr/local/bin arduino-cli

COPY arduino-cli.yaml /etc/arduino-cli.yaml

# The Arduino core, its toolchain and the Servo library. Wire and EEPROM come
# with the core.
RUN arduino-cli --config-file /etc/arduino-cli.yaml core update-index \
 && arduino-cli --config-file /etc/arduino-cli.yaml core install "arduino:avr@${AVR_CORE_VERSION}" \
 && arduino-cli --config-file /etc/arduino-cli.yaml lib install "Servo@${SERVO_VERSION}" \
 && rm -rf /opt/arduino/downloads

# delay() lets the processor sleep instead of spinning (core/delay.c): the
# simulator then skips the waiting. The original is renamed and stays unused.
# Changing core/delay.c means raising ROOM_CORE_PATCH, which is part of the
# toolchain id and thus of the application server's cache key.
ARG ROOM_CORE_PATCH=delay-sleep-1
COPY core/delay.c /tmp/room-delay.c
RUN wiring="/opt/arduino/data/packages/arduino/hardware/avr/${AVR_CORE_VERSION}/cores/arduino/wiring.c" \
 && grep -q '^void delay(unsigned long ms)$' "$wiring" \
 && sed -i 's/^void delay(unsigned long ms)$/void room_original_delay(unsigned long ms)/' "$wiring" \
 && cat /tmp/room-delay.c >> "$wiring" \
 && rm /tmp/room-delay.c

# The display library, written for rOOm.
COPY libraries/LiquidCrystal_I2C /opt/arduino/user/libraries/LiquidCrystal_I2C

# Compile the core once: requests then only compile the learner's sketch.
COPY warmup /tmp/warmup
RUN arduino-cli --config-file /etc/arduino-cli.yaml compile \
      --fqbn arduino:avr:uno --build-path /tmp/warmup-build /tmp/warmup \
 && rm -rf /tmp/warmup /tmp/warmup-build \
 && chmod -R a+rX /opt/arduino

COPY --from=builder /arduino-compiler /usr/local/bin/arduino-compiler

ENV ARDUINO_CLI_VERSION=${ARDUINO_CLI_VERSION} \
    AVR_CORE_VERSION=${AVR_CORE_VERSION} \
    SERVO_VERSION=${SERVO_VERSION} \
    ROOM_CORE_PATCH=${ROOM_CORE_PATCH} \
    PORT=8200

# Unprivileged user; the only writable place is /tmp, which the run command
# mounts as a memory file system on an otherwise read-only container.
USER 65534:65534
EXPOSE 8200
ENTRYPOINT ["/usr/local/bin/arduino-compiler"]
