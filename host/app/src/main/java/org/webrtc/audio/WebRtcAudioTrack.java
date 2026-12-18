package org.webrtc.audio;

import android.content.Context;
import android.media.AudioManager;
import android.media.AudioAttributes;
import android.os.Process;
import java.nio.ByteBuffer;
import java.util.concurrent.TimeUnit;

/** Decoded PCM sink for the pinned libwebrtc JNI ABI; no hardware speaker is opened. */
class WebRtcAudioTrack {
    private long nativeAudioTrack;
    private ByteBuffer buffer;
    private volatile boolean running,muted;
    private Thread thread;
    WebRtcAudioTrack(Context c,AudioManager a) {}
    WebRtcAudioTrack(Context c,AudioManager a,AudioAttributes attrs,JavaAudioDeviceModule.AudioTrackErrorCallback error,
        JavaAudioDeviceModule.AudioTrackStateCallback state,JavaAudioDeviceModule.PlaybackSamplesReadyCallback samples,boolean latency,boolean checkPlayState) {}
    public void setNativeAudioTrack(long value){nativeAudioTrack=value;}
    private int initPlayout(int rate,int channels,double factor){if(rate!=16000 || channels!=1)return -1;buffer=ByteBuffer.allocateDirect(320);nativeCacheDirectBufferAddress(nativeAudioTrack,buffer);return 320;}
    private boolean startPlayout() {
        running=true;thread=new Thread(()->{Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);long next=System.nanoTime();
            while(running)try{buffer.clear();nativeGetPlayoutData(nativeAudioTrack,320);byte[] frame=new byte[320];buffer.position(0);buffer.get(frame);PhonePcm.play(muted?new byte[320]:frame);next+=10000000L;long delay=next-System.nanoTime();if(delay>0)TimeUnit.NANOSECONDS.sleep(delay);else if(delay< -100000000L)next=System.nanoTime();}catch(InterruptedException error){break;}
        },"phone-opus-inject");thread.start();return true;
    }
    private boolean stopPlayout(){running=false;if(thread!=null){thread.interrupt();try{thread.join(2000);}catch(InterruptedException error){Thread.currentThread().interrupt();}}return thread==null || !thread.isAlive();}
    private int getStreamMaxVolume(){return 1;}
    private boolean setStreamVolume(int volume){return true;}
    private int getStreamVolume(){return 1;}
    private int GetPlayoutUnderrunCount(){return 0;}
    private int getBufferSizeInFrames(){return 160;}
    private int getInitialBufferSizeInFrames(){return 160;}
    public void setSpeakerMute(boolean value){muted=value;}
    private static native void nativeCacheDirectBufferAddress(long pointer,ByteBuffer buffer);
    private static native void nativeGetPlayoutData(long pointer,int bytes);
}
