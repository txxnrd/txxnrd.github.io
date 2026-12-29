# WhenArena Human Study

Participant entry: https://txxnrd.github.io/whenarena-human/

This directory contains the public browser client only. Study annotations,
participant records, research credentials and original frames remain on the
study API server. Participant sessions use bearer authentication over HTTPS;
tokens are sent in headers, never image URLs. Frames are delivered sequentially
and the first trigger locks the response timestamp server-side.

`research.html` requires the study's separate researcher key. Neither that key
nor any reference answer is included in this repository.
