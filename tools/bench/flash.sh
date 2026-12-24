#!/bin/sh
# Erases a bench board and flashes MeshCore 1.18.0 built with the bench radio as its defaults
# (`bench.ts`), so that it never sends on the mesh's 869.618, not even its first advert.
#   sh tools/bench/flash.sh <build dir> <PlatformIO environment> <port>
#   sh tools/bench/flash.sh "$TMPDIR/mc" heltec_v4_repeater /dev/cu.usbmodem1201
#   sh tools/bench/flash.sh "$TMPDIR/mc" Heltec_v3_companion_radio_usb /dev/cu.usbserial-0001
# The build dir is a clone of the firmware made here; `.firmware/` itself is read only.
set -e
dir="$1"
env="$2"
port="$3"
if [ ! -d "$dir" ]; then
  git clone -q --no-hardlinks "$(dirname "$0")/../../.firmware" "$dir"
fi
cd "$dir"
git checkout -q repeater-v1.18.0
git checkout -q -- platformio.ini variants
sed -i '' 's/-D LORA_FREQ=869.618/-D LORA_FREQ=869.475/' platformio.ini
sed -i '' 's/^  -D LORA_SF=8$/  -D LORA_SF=8\
  -D LORA_CR=8/' platformio.ini
sed -i '' -E 's/-D LORA_TX_POWER=[0-9]+.*/-D LORA_TX_POWER=1/' variants/*/platformio.ini
grep -q 'LORA_FREQ=869.475' platformio.ini || { echo 'bench radio not set: stopped'; exit 1; }
pio run -e "$env"
pio run -e "$env" -t erase --upload-port "$port"
pio run -e "$env" -t upload --upload-port "$port"
