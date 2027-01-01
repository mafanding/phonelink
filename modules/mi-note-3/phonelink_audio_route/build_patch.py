#!/usr/bin/env python3
"""Rebuild the patched Mi Note 3 audio files for phonelink_audio_route.

Inputs: original vendor files taken from a Mi Note 3 (jason, LineageOS 22.2):
  - /vendor/etc/audio_policy_configuration.xml
  - /vendor/lib/hw/audio.primary.sdm660.so   (32-bit vendor lib)
  - /vendor/lib64/hw/audio.primary.sdm660.so (64-bit vendor lib)

Outputs (relative to this script's module directory):
  - system/vendor/etc/audio_policy_configuration.xml
  - system/vendor/lib/hw/audio.primary.sdm660.so
  - system/vendor/lib64/hw/audio.primary.sdm660.so

Usage:
  ./build_patch.py <orig_policy.xml> <orig_audio32.so> <orig_audio64.so>
"""
import struct
import sys
from pathlib import Path

MODULE_DIR = Path(__file__).resolve().parent

OLD_MIX = """                <mixPort name="voice_tx" role="source">
                    <profile name="" format="AUDIO_FORMAT_PCM_16_BIT"
                             samplingRates="8000 16000 48000" channelMasks="AUDIO_CHANNEL_OUT_MONO AUDIO_CHANNEL_OUT_STEREO"/>
                </mixPort>
"""
NEW_MIX = OLD_MIX + """                <mixPort name="incall_music_uplink" role="source"
                         flags="AUDIO_OUTPUT_FLAG_INCALL_MUSIC">
                    <profile name="" format="AUDIO_FORMAT_PCM_16_BIT"
                             samplingRates="8000 16000 48000" channelMasks="AUDIO_CHANNEL_OUT_STEREO"/>
                </mixPort>
"""

OLD_ROUTE = """                <route type="mix" sink="Telephony Tx"
                       sources="voice_tx"/>"""
NEW_ROUTE = """                <route type="mix" sink="Telephony Tx"
                       sources="voice_tx,incall_music_uplink"/>"""


def patch_xml(src: Path, dst: Path) -> None:
    text = src.read_text(encoding="utf-8")
    if OLD_MIX not in text or OLD_ROUTE not in text:
        raise SystemExit(f"unexpected audio_policy_configuration.xml layout: {src}")
    text = text.replace(OLD_MIX, NEW_MIX, 1).replace(OLD_ROUTE, NEW_ROUTE, 1)
    dst.write_text(text, encoding="utf-8")


def patch_so(src: Path, dst: Path) -> None:
    data = bytearray(src.read_bytes())
    needle = struct.pack("<IIII", 1, 1, 35, 35)
    offset = data.find(needle)
    if offset < 0:
        raise SystemExit(f"PCM device table entry (1,1,35,35) not found in {src}")
    struct.pack_into("<II", data, offset + 8, 1, 1)
    dst.write_bytes(data)


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    orig_policy, orig_audio32, orig_audio64 = map(Path, sys.argv[1:4])
    patch_xml(orig_policy, MODULE_DIR / "system/vendor/etc/audio_policy_configuration.xml")
    patch_so(orig_audio32, MODULE_DIR / "system/vendor/lib/hw/audio.primary.sdm660.so")
    patch_so(orig_audio64, MODULE_DIR / "system/vendor/lib64/hw/audio.primary.sdm660.so")
    print("patched files written to", MODULE_DIR / "system")


if __name__ == "__main__":
    main()
