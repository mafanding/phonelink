package app.phonelink.host;

import java.util.regex.*;

/** RFC 7587: advertise the decoder's preference without changing voice bitrate. */
final class OpusDtx {
    static String prefer(String sdp) {
        Matcher mapping=Pattern.compile("(?im)^a=rtpmap:(\\d+) opus/48000[^\\r\\n]*").matcher(sdp);
        String result=sdp;
        while(mapping.find()) {
            String prefix="a=fmtp:"+mapping.group(1)+" ";
            Matcher fmtp=Pattern.compile("(?m)^"+Pattern.quote(prefix)+"([^\\r\\n]*)").matcher(result);
            if(fmtp.find()) {
                String params=fmtp.group(1).replaceAll("(?i)(^|;)\\s*usedtx=[^;]*", "");
                result=fmtp.replaceFirst(Matcher.quoteReplacement(prefix+params+";usedtx=1"));
            } else result=result.replace(mapping.group(),mapping.group()+"\r\n"+prefix+"usedtx=1");
        }
        return result;
    }
}
