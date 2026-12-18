package org.webrtc.audio;

import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/** Device-local PCM only. Six-second onset buffer, paced at 10 ms with bounded catch-up. */
public final class PhonePcm {
    private static final short[] input=new short[96000];
    private static int head,count;
    private static long next;
    public static volatile Consumer<byte[]> output;
    private static byte[] half;
    private PhonePcm() {}
    public static synchronized void capture(byte[] frame) {
        if(frame.length!=640)throw new IllegalArgumentException("Expected 20ms local PCM");
        if(count+320>input.length)throw new IllegalStateException("Local onset buffer exceeded six seconds");
        for(int i=0;i<320;i++)input[(head+count+i)%input.length]=(short)((frame[i*2]&255)|(frame[i*2+1]<<8));
        count+=320;
    }
    public static byte[] read() throws InterruptedException {
        long deadline;
        synchronized(PhonePcm.class){long now=System.nanoTime();if(next==0||now-next>100000000L)next=now;next+=10000000L;deadline=next;}
        long delay=deadline-System.nanoTime();if(delay>0)TimeUnit.NANOSECONDS.sleep(delay);
        synchronized(PhonePcm.class){
            byte[] frame=new byte[320];if(count<160)return frame;
            int consumed=count>1600?176:160;
            for(int i=0;i<160;i++){
                double p=i*consumed/160.0;int index=(int)p;double fraction=p-index;
                short value=(short)Math.round(input[(head+index)%input.length]*(1-fraction)+input[(head+Math.min(index+1,consumed-1))%input.length]*fraction);
                frame[i*2]=(byte)value;frame[i*2+1]=(byte)(value>>8);
            }
            head=(head+consumed)%input.length;count-=consumed;return frame;
        }
    }
    static synchronized void play(byte[] frame) {
        if(frame.length!=320)return;
        if(half==null){half=frame;return;}
        byte[] combined=new byte[640];System.arraycopy(half,0,combined,0,320);System.arraycopy(frame,0,combined,320,320);half=null;
        Consumer<byte[]> sink=output;if(sink!=null)sink.accept(combined);
    }
    public static synchronized void clear(){head=0;count=0;half=null;next=0;}
}
