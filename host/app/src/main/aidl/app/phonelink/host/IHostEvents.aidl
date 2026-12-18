package app.phonelink.host;
interface IHostEvents {
    oneway void event(String json);
    oneway void pcm(in byte[] frame);
    boolean markAttempt(String id);
}
