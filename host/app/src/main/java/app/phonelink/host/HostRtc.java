package app.phonelink.host;

import android.content.Context;
import android.util.Log;
import org.json.*;
import org.webrtc.*;
import org.webrtc.audio.JavaAudioDeviceModule;
import org.webrtc.audio.PhonePcm;
import java.util.*;
import java.util.function.Consumer;

/** One audio-only, bidirectional Opus peer to server. Never hold locks across WebRTC JNI calls. */
final class HostRtc {
    private static final String TAG = "HostRtc";
    private final Object stateLock = new Object();
    private final PeerConnectionFactory factory;
    private final JavaAudioDeviceModule device;
    private PeerConnection peer;
    private AudioTrack track;
    private AudioSource source;
    private final Consumer<JSONObject> send;
    private final Consumer<String> status;
    private boolean remoteSet;
    private volatile boolean captureStopped;
    private final java.util.concurrent.atomic.AtomicBoolean closed = new java.util.concurrent.atomic.AtomicBoolean();
    private volatile boolean remoteTrack;
    private final List<IceCandidate> candidates = new ArrayList<>();
    volatile boolean connected, rtpReceived;
    private long lastStats;

    HostRtc(Context context, Consumer<JSONObject> send, Consumer<String> status) {
        this.send = send;
        this.status = status;
        PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(context).createInitializationOptions());
        device = JavaAudioDeviceModule.builder(context)
            .setSampleRate(16000)
            .setUseHardwareAcousticEchoCanceler(false)
            .setUseHardwareNoiseSuppressor(false)
            .setEnableVolumeLogger(false)
            .setAudioBufferCallback((buffer, format, channels, rate, bytes, time) -> {
                if (format != 2 || channels != 1 || rate != 16000 || buffer.capacity() != 320) {
                    throw new IllegalStateException("Unexpected capture PCM format");
                }
                byte[] frame = new byte[320];
                if (!captureStopped) {
                    try {
                        frame = PhonePcm.read();
                    } catch (InterruptedException error) {
                        Thread.currentThread().interrupt();
                    }
                }
                CaptureBuffer.fill(buffer, frame);
                return System.nanoTime();
            })
            .createAudioDeviceModule();
        device.setAudioRecordEnabled(false);
        factory = PeerConnectionFactory.builder().setAudioDeviceModule(device).createPeerConnectionFactory();
    }

    void offer(String sdp, JSONArray servers) throws JSONException {
        closePeer();
        List<PeerConnection.IceServer> ice = new ArrayList<>();
        for (int i = 0; i < servers.length(); i++) {
            JSONObject item = servers.getJSONObject(i);
            JSONArray urls = item.getJSONArray("urls");
            List<String> values = new ArrayList<>();
            for (int j = 0; j < urls.length(); j++) values.add(urls.getString(j));
            ice.add(
                PeerConnection.IceServer.builder(values)
                    .setUsername(item.optString("username"))
                    .setPassword(item.optString("credential"))
                    .createIceServer()
            );
        }
        PeerConnection.RTCConfiguration config = new PeerConnection.RTCConfiguration(ice);
        config.sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN;

        PeerConnection created = factory.createPeerConnection(config, new PeerConnection.Observer() {
            public void onSignalingChange(PeerConnection.SignalingState s) {}

            public void onIceConnectionChange(PeerConnection.IceConnectionState s) {
                Log.i(TAG, "ICE state=" + s.name());
                connected = s == PeerConnection.IceConnectionState.CONNECTED || s == PeerConnection.IceConnectionState.COMPLETED;
                status.accept(connected && remoteTrack ? "音频已就绪" : "音频：" + s.name());
            }

            public void onIceConnectionReceivingChange(boolean value) {}
            public void onIceGatheringChange(PeerConnection.IceGatheringState s) {}

            public void onIceCandidate(IceCandidate value) {
                send.accept(json("v", 2, "t", "candidate", "candidate", json("candidate", value.sdp, "sdpMid", value.sdpMid, "sdpMLineIndex", value.sdpMLineIndex)));
            }

            public void onIceCandidatesRemoved(IceCandidate[] values) {}
            public void onAddStream(MediaStream value) {}
            public void onRemoveStream(MediaStream value) {}
            public void onDataChannel(DataChannel value) { value.close(); }
            public void onRenegotiationNeeded() {}

            public void onAddTrack(RtpReceiver receiver, MediaStream[] streams) {
                remoteTrack = receiver.track() != null && receiver.track().kind().equals("audio");
                if (connected && remoteTrack) status.accept("音频已就绪");
            }
        });
        if (created == null) throw new IllegalStateException("WebRTC peer creation failed");

        MediaConstraints constraints = new MediaConstraints();
        for (String name : new String[]{"googEchoCancellation", "googAutoGainControl", "googNoiseSuppression", "googHighpassFilter"}) {
            constraints.mandatory.add(new MediaConstraints.KeyValuePair(name, "false"));
        }
        AudioSource createdSource = factory.createAudioSource(constraints);
        AudioTrack createdTrack = factory.createAudioTrack("cellular-downlink", createdSource);
        created.addTrack(createdTrack, Collections.singletonList("cellular"));

        synchronized (stateLock) {
            peer = created;
            source = createdSource;
            track = createdTrack;
        }

        created.setRemoteDescription(new Sdp() {
            public void onSetSuccess() {
                List<IceCandidate> queued;
                synchronized (stateLock) {
                    if (peer != created) return;
                    remoteSet = true;
                    queued = new ArrayList<>(candidates);
                    candidates.clear();
                }
                for (IceCandidate c : queued) created.addIceCandidate(c);
                created.createAnswer(new Sdp() {
                    public void onCreateSuccess(SessionDescription desc) {
                        SessionDescription answer = new SessionDescription(desc.type, OpusDtx.prefer(desc.description));
                        synchronized (stateLock) {
                            if (peer != created) return;
                        }
                        created.setLocalDescription(new Sdp() {
                            public void onSetSuccess() {
                                send.accept(json("v", 2, "t", "answer", "sdp", answer.description));
                            }
                        }, answer);
                    }
                }, new MediaConstraints());
            }
        }, new SessionDescription(SessionDescription.Type.OFFER, sdp));
    }

    void candidate(JSONObject candidate) throws JSONException {
        IceCandidate value = new IceCandidate(candidate.optString("sdpMid"), candidate.getInt("sdpMLineIndex"), candidate.getString("candidate"));
        PeerConnection target = null;
        synchronized (stateLock) {
            if (peer != null && remoteSet) target = peer;
            else if (candidates.size() < 100) candidates.add(value);
        }
        if (target != null) target.addIceCandidate(value);
    }

    boolean ready() {
        PeerConnection current = null;
        synchronized (stateLock) {
            if (peer != null && connected && !rtpReceived && System.currentTimeMillis() - lastStats > 500) {
                lastStats = System.currentTimeMillis();
                current = peer;
            }
        }
        if (current != null) {
            PeerConnection target = current;
            target.getStats(report -> {
                synchronized (stateLock) {
                    if (peer != target) return;
                }
                for (RTCStats stat : report.getStatsMap().values()) {
                    Object packets = stat.getMembers().get("packetsReceived");
                    if (stat.getType().equals("inbound-rtp") && "audio".equals(stat.getMembers().get("kind")) && packets instanceof Number && ((Number) packets).longValue() > 0) {
                        rtpReceived = true;
                    }
                }
            });
        }
        return connected && remoteTrack && rtpReceived;
    }

    private void closePeer() {
        PeerConnection oldPeer;
        AudioTrack oldTrack;
        AudioSource oldSource;
        synchronized (stateLock) {
            connected = false;
            remoteTrack = false;
            rtpReceived = false;
            lastStats = 0;
            remoteSet = false;
            candidates.clear();
            oldPeer = peer;
            peer = null;
            oldTrack = track;
            track = null;
            oldSource = source;
            source = null;
        }
        if (oldPeer != null) { oldPeer.close(); oldPeer.dispose(); }
        if (oldTrack != null) oldTrack.dispose();
        if (oldSource != null) oldSource.dispose();
        PhonePcm.clear();
    }

    void stopCapture() { captureStopped = true; }

    void close() {
        if (!closed.compareAndSet(false, true)) return;
        stopCapture();
        device.requestStopRecording();
        closePeer();
        factory.dispose();
        device.release();
    }

    private class Sdp implements SdpObserver {
        public void onCreateSuccess(SessionDescription value) {}
        public void onSetSuccess() {}
        public void onCreateFailure(String error) { Log.e(TAG, "SDP create failure: " + error); status.accept("音频失败：" + error); }
        public void onSetFailure(String error) { Log.e(TAG, "SDP set failure: " + error); status.accept("音频失败：" + error); }
    }

    static JSONObject json(Object... values) {
        JSONObject o = new JSONObject();
        try {
            for (int i = 0; i < values.length; i += 2) o.put((String) values[i], values[i + 1]);
        } catch (JSONException error) {
            throw new IllegalArgumentException(error);
        }
        return o;
    }
}
