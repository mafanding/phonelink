package app.phonelink.host;

import java.util.ArrayDeque;
import java.util.function.Consumer;

/** Signaling/RTP ordering barrier; exact call state comes from the shell, never audio analysis. */
public final class HostCapture {
    private final ArrayDeque<byte[]> onset = new ArrayDeque<>();
    private final Consumer<byte[]> sink;
    private final Runnable clear;
    private String barrier = "";

    public HostCapture(Consumer<byte[]> sink, Runnable clear) {
        this.sink = sink;
        this.clear = clear;
    }

    public synchronized void prepare() {
        onset.clear();
        clear.run();
    }

    public synchronized void state(String eventId) {
        barrier = eventId;
    }

    public synchronized void capture(byte[] value) {
        if (!barrier.isEmpty()) {
            if (onset.size() >= 300) throw new IllegalStateException("通话状态确认超过六秒，已停止音频");
            onset.addLast(value.clone());
        } else {
            sink.accept(value);
        }
    }

    public synchronized void acknowledge(String id) {
        if (!id.equals(barrier)) return;
        barrier = "";
        while (!onset.isEmpty()) sink.accept(onset.removeFirst());
    }

    public synchronized void reset() {
        onset.clear();
        barrier = "";
        clear.run();
    }
}
