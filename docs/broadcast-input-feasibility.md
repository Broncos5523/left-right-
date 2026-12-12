# Broadcast input feasibility
The lab has no verified live commercial provider input. Account credentials grant playback, not necessarily machine processing. Never extract protected streams, bypass DRM or geographic restrictions, or collect credentials. Free official listening pages are candidates for permission inquiries, not verified machine-readable endpoints.

* Prime Video: https://www.primevideo.com/help?nodeId=202095490
* Supported browser capture: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia — user gesture and browser permission; audio not guaranteed; protection still applies.
* Candidate NHL official radio: https://www.nhl.com/capitals/multimedia/caps-radio and https://www.nhl.com/devils/team/devils-hockey-network — listening is advertised, automated processing permission unverified.
* Existing Xfinity/ESPN, Prime, Peacock, Apple TV and Netflix: no authorized direct media adapter verified.

Run a finite, silent diagnostic on owned or explicitly licensed local media:
`python tools/broadcast_media_probe.py sample.wav --seconds 12`
For an explicitly authorized, unprotected direct HTTPS media source only, add `--authorized-remote`. This is a local CLI, not a hosted fetch endpoint. No media saved or broadcast. A successful probe indicates decoded samples, not rights, event accuracy, latency, or continuous operation. All production integration disabled.
