#!/usr/bin/env python3
"""Check the no-speaker adapter against the pinned AAR's Java/JNI signatures."""
import os
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
javap = str(Path(os.environ['JAVA_HOME']) / 'bin/javap')
name = 'org.webrtc.audio.WebRtcAudioTrack'

def signatures(classpath):
    output = subprocess.check_output([javap, '-p', '-s', '-classpath', str(classpath), name], text=True)
    result = {}
    declaration = ''
    for line in output.splitlines():
        if 'descriptor:' in line:
            if declaration:
                result[declaration.split('(')[0].split()[-1]] = line.split('descriptor:')[1].strip()
            declaration = ''
        elif '(' in line:
            declaration = line
    return result

original = signatures(root / 'host/app/build/webrtc/classes.jar')
adapter = signatures(root / 'host/app/build/intermediates/javac/debug/compileDebugJavaWithJavac/classes')
for method in [name, 'setNativeAudioTrack', 'initPlayout', 'startPlayout', 'stopPlayout',
               'getStreamMaxVolume', 'setStreamVolume', 'getStreamVolume', 'GetPlayoutUnderrunCount',
               'getBufferSizeInFrames', 'getInitialBufferSizeInFrames', 'setSpeakerMute',
               'nativeCacheDirectBufferAddress', 'nativeGetPlayoutData']:
    assert original[method] == adapter[method], f'Pinned WebRTC JNI ABI mismatch: {method}'
print('Pinned WebRTC no-speaker adapter Java/JNI signatures passed')
