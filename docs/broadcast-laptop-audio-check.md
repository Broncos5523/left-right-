# Laptop selected-tab audio check

`tools/browser-audio-check.html` is a self-contained local diagnostic that can be opened directly in desktop Chrome. There are no packages or server to install on the user's laptop. It uses the browser's normal source picker, which requires the user to press Start and select a tab for each attempt.

Mute the laptop speakers before starting, while leaving the source player's audio on. This also keeps the laptop quiet when sharing ends and the browser restores the tab's original local playback. Choose the tab playing the source and enable Share tab audio. The default diagnostic checks sound for approximately twelve seconds and stops capture. The elapsed duration is measured rather than assumed exact; browser scheduling can delay a timer.

The page requests a browser tab with local playback suppression, excludes whole-screen and system audio choices, and checks the returned track settings. A non-tab source, missing audio track or unconfirmed `suppressLocalAudioPlayback: true` stops all supplied tracks. A zero-output Web Audio graph measures RMS level without replaying the captured sound. The page never requests a microphone, reads video frames, records media or sends audio. Its Content Security Policy blocks network connections. It does not read or export the selected tab's URL/title, credentials, raw samples or transcript.

Copy result copies only bounded diagnostic fields: signal presence, browser-confirmed playback suppression, the number of measurement windows, peak RMS and elapsed duration. If clipboard access is unavailable, a selectable text result appears. The source can still be silent even when an audio track exists; silence does not pass the signal check. The RMS threshold is only a signal diagnostic and does not replace the speech model's confidence gates.

Phones/tablets can continue to serve as the controller. This diagnostic's selected-tab capture path targets desktop Chrome and presents a clear laptop instruction when the browser lacks the needed APIs. A successful sound check does not establish permission to extract protected streams, a commercial-provider integration, live speech recognition, independent score reading, background reliability or television synchronization. It contains no provider-specific playback automation or production transport.

The next connection must bridge actual captured samples to the local speech runtime with an observed timebase; this diagnostic does not send samples to the existing offline Python model or to a remote service.

Primary browser documentation:

- https://developer.chrome.com/blog/screen-sharing-improvements-in-chrome-109
- https://developer.chrome.com/docs/web-platform/screen-sharing-controls
- https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia

Browser checks use generated original tone media, never the user's recording or a commercial stream. Cases include actual selected-tab audio capture, unsupported capture, absent audio, wrong surface, unconfirmed suppression, denied/cancelled permission and a late stream returned after Stop.
