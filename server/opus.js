// RFC 7587 usedtx is a receive-only preference; each endpoint advertises it.
export function preferOpusDtx(sdp) {
  return sdp
    .replace(/^(a=rtpmap:(\d+) opus\/48000[^\r\n]*)(\r?\n)/gmi, (line, mapping, pt, newline) => {
      const fmtp = new RegExp(`^a=fmtp:${pt} ([^\\r\\n]*)`, 'm');
      return fmtp.test(sdp) ? line : `${mapping}${newline}a=fmtp:${pt} usedtx=1${newline}`;
    })
    .replace(/^a=fmtp:(\d+) ([^\r\n]*)/gm, (line, pt, params) => {
      if (!new RegExp(`^a=rtpmap:${pt} opus/48000`, 'mi').test(sdp)) return line;
      return `a=fmtp:${pt} ${params
        .split(';')
        .filter(p => !/^\s*usedtx=/i.test(p))
        .concat('usedtx=1')
        .join(';')}`;
    });
}
