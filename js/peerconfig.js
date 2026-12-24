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
// PeerJS is loaded from unpkg; if that CDN is blocked, load it from jsDelivr instead.
window.apexPeerFallback = () => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'; document.head.appendChild(s); };
