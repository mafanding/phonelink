public class AudioPolicyRouteTest {
    public static void main(String[] args) {
        String android12 = ""
            + "- Output 69 dump:\n"
            + " Flags 00010000\n"
            + " Devices: {type:0x10000,address:}\n"
            + " AudioTrack Clients:\n"
            + "  Client 1:\n"
            + "   Session Id: 42\n"
            + "   - State: Active\n"
            + " AudioTrack active\n";

        AudioPolicyRoute r12 = AudioPolicyRoute.find(android12, 42);
        if (r12.output != 69 || !r12.injectable()) {
            throw new AssertionError("Android 12 INCALL_MUSIC route failed: out=" + r12.output + " flags=" + Integer.toHexString(r12.flags));
        }

        String hyperos13 = ""
            + "  4. Port ID: 14; I/O handle: 69; Latency: 50; 0x80000000 (AUDIO_OUTPUT_FLAG_INCALL_MUSIC)\n"
            + "     AUDIO_FORMAT_PCM_16_BIT; 48000; Channel mask: 0x3\n"
            + "     Devices: {AUDIO_DEVICE_OUT_TELEPHONY_TX, @:}\n"
            + "     Global active count: 1\n"
            + "   - AudioTrack clients (1):\n"
            + "      1. Port ID: 31; Session ID: 73; uid 10112; State: Active\n"
            + "         AUDIO_FORMAT_PCM_16_BIT; 16000; Channel mask: 0x3\n"
            + " Inputs (0):\n";

        AudioPolicyRoute r13 = AudioPolicyRoute.find(hyperos13, 73);
        if (r13.output != 69 || !r13.injectable()) {
            throw new AssertionError("HyperOS Android 13 INCALL_MUSIC route failed: out=" + r13.output + " flags=" + Integer.toHexString(r13.flags));
        }

        String inactive13 = hyperos13.replace("State: Active", "State: Inactive");
        AudioPolicyRoute r13Inactive = AudioPolicyRoute.find(inactive13, 73);
        if (r13Inactive.injectable()) {
            throw new AssertionError("Inactive client must not be injectable");
        }

        String android15Legacy = ""
            + " Outputs (3):\n"
            + "  1. Port ID: 1; I/O handle: 13; IOProfile name:primary output; Latency: 50; 0x0006 (AUDIO_OUTPUT_FLAG_PRIMARY|AUDIO_OUTPUT_FLAG_FAST)\n"
            + "     AUDIO_FORMAT_PCM_16_BIT; 48000; Channel mask: 0x3\n"
            + "     Devices: {AUDIO_DEVICE_OUT_EARPIECE, @:}\n"
            + "   - AudioTrack clients (1):\n"
            + "      1. Port ID: 23; Session ID: 81; uid 1001; State: Active\n"
            + "  2. Port ID: 5; I/O handle: 29; IOProfile name:deep_buffer; Latency: 80; 0x0008 (AUDIO_OUTPUT_FLAG_DEEP_BUFFER)\n"
            + "     AUDIO_FORMAT_PCM_16_BIT; 48000; Channel mask: 0x3\n"
            + "     Devices: {AUDIO_DEVICE_OUT_SPEAKER, @:}\n"
            + "  3. Port ID: 9; I/O handle: 53; IOProfile name:voice_tx; Latency: 112; 0x0000 (AUDIO_OUTPUT_FLAG_NONE)\n"
            + "     AUDIO_FORMAT_PCM_16_BIT; 48000; Channel mask: 0x3\n"
            + "     Devices: {AUDIO_DEVICE_OUT_TELEPHONY_TX, @:}\n"
            + "   - AudioTrack clients (1):\n"
            + "      1. Port ID: 38; Session ID: 177; uid 10479; State: Active\n"
            + " Inputs (0):\n";

        AudioPolicyRoute r15 = AudioPolicyRoute.find(android15Legacy, 177);
        if (r15.output != 53 || !r15.injectable()) {
            throw new AssertionError("Android 15 legacy voice_tx route failed: out=" + r15.output + " flags=" + Integer.toHexString(r15.flags));
        }

        String inactive15 = android15Legacy.replace("Session ID: 177; uid 10479; State: Active", "Session ID: 177; uid 10479; State: Inactive");
        if (AudioPolicyRoute.find(inactive15, 177).injectable()) {
            throw new AssertionError("Inactive legacy client must not be injectable");
        }

        // A modern ROM that declares INCALL_MUSIC elsewhere must still require it on this session's output.
        String hyperosWithPrimaryClient = hyperos13.replace("Session ID: 73", "Session ID: 74");
        if (AudioPolicyRoute.find(hyperosWithPrimaryClient, 73).injectable()) {
            throw new AssertionError("Non-INCALL_MUSIC client on an INCALL_MUSIC-capable ROM must not be injectable");
        }

        System.out.println("AudioPolicyRouteTest PASSED (Android 12 + Android 13 HyperOS + Android 15 legacy voice_tx)");
    }
}
