package app.phonelink.host;

import java.nio.ByteBuffer;

/** JNI always receives one complete PCM block, including underflow and shutdown silence. */
final class CaptureBuffer {
    static void fill(ByteBuffer target,byte[] frame){
        if(target==null||!target.isDirect()||target.capacity()!=320)throw new IllegalArgumentException("Expected direct 10ms PCM buffer");
        target.clear();
        if(frame!=null&&frame.length==320)target.put(frame);
        else while(target.hasRemaining())target.put((byte)0);
        target.flip();
    }
}
