// Shared WebRTC settings for the game and the phone controller.
// STUN finds the public address; the TURN relay is the fallback when Wi-Fi blocks direct phone-to-laptop links
// (guest Wi-Fi, client isolation, mobile data, some iPhones). Public relays are free but best-effort.
window.APEX_PEER = {
  debug: 1,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
      { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }
    ],
    iceCandidatePoolSize: 4
  }
};
