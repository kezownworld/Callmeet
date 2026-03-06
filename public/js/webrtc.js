// WebRTC connection manager
const WebRTCManager = {
    peers: new Map(),
    localStream: null,
    screenStream: null,
    onRemoteStream: null,
    onScreenShareEnded: null,

    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ],

    async initLocalStream(audio = true, video = true) {
        try {
            this.localStream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
                video: { width: { ideal: 1920, min: 1280 }, height: { ideal: 1080, min: 720 }, frameRate: { ideal: 30 } }
            });
            this.localStream.getAudioTracks().forEach(t => t.enabled = audio);
            this.localStream.getVideoTracks().forEach(t => t.enabled = video);
            return this.localStream;
        } catch (err) {
            console.warn('Camera failed, trying audio only:', err);
            try {
                this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
                this.localStream.getAudioTracks().forEach(t => t.enabled = audio);
                return this.localStream;
            } catch { return null; }
        }
    },

    createPeerConnection(peerId, socket) {
        const pc = new RTCPeerConnection({ iceServers: this.iceServers });

        if (this.localStream) {
            this.localStream.getTracks().forEach(track => pc.addTrack(track, this.localStream));
        }

        pc.ontrack = (e) => {
            if (this.onRemoteStream) this.onRemoteStream(peerId, e.streams[0]);
        };

        pc.onicecandidate = (e) => {
            if (e.candidate) socket.emit('ice-candidate', { to: peerId, candidate: e.candidate });
        };

        pc.onconnectionstatechange = () => {
            console.log(`[WebRTC] ${peerId}: ${pc.connectionState}`);
        };

        this.peers.set(peerId, pc);
        return pc;
    },

    async createOffer(peerId, socket) {
        const pc = this.peers.get(peerId);
        if (!pc) return;
        const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
        await pc.setLocalDescription(offer);
        socket.emit('offer', { to: peerId, offer: pc.localDescription });
    },

    async handleOffer(peerId, offer, socket) {
        let pc = this.peers.get(peerId);
        if (!pc) pc = this.createPeerConnection(peerId, socket);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('answer', { to: peerId, answer: pc.localDescription });
    },

    async handleAnswer(peerId, answer) {
        const pc = this.peers.get(peerId);
        if (pc) await pc.setRemoteDescription(new RTCSessionDescription(answer));
    },

    async addIceCandidate(peerId, candidate) {
        const pc = this.peers.get(peerId);
        if (pc) await pc.addIceCandidate(new RTCIceCandidate(candidate));
    },

    toggleAudio(on) {
        if (this.localStream) this.localStream.getAudioTracks().forEach(t => t.enabled = on);
    },

    toggleVideo(on) {
        if (this.localStream) this.localStream.getVideoTracks().forEach(t => t.enabled = on);
    },

    facingMode: 'user',

    async flipCamera() {
        this.facingMode = this.facingMode === 'user' ? 'environment' : 'user';
        try {
            const newStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: this.facingMode, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
                audio: false
            });
            const newTrack = newStream.getVideoTracks()[0];
            // Stop old video track
            if (this.localStream) {
                const old = this.localStream.getVideoTracks()[0];
                if (old) old.stop();
                this.localStream.removeTrack(old);
                this.localStream.addTrack(newTrack);
            }
            // Replace in all peers
            this.peers.forEach(pc => {
                const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
                if (sender) sender.replaceTrack(newTrack);
            });
            return newTrack;
        } catch (err) {
            console.error('Flip camera error:', err);
            return null;
        }
    },

    async startScreenShare() {
        try {
            this.screenStream = await navigator.mediaDevices.getDisplayMedia({
                video: { cursor: 'always' },
                audio: false
            });

            const screenTrack = this.screenStream.getVideoTracks()[0];

            // Replace video track in all peer connections
            this.peers.forEach(pc => {
                const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
                if (sender) sender.replaceTrack(screenTrack);
            });

            // When browser "Stop sharing" is clicked
            screenTrack.onended = () => {
                this.stopScreenShare();
                if (this.onScreenShareEnded) this.onScreenShareEnded();
            };

            return this.screenStream;
        } catch (err) {
            console.error('Screen share error:', err);
            return null;
        }
    },

    stopScreenShare() {
        if (this.screenStream) {
            this.screenStream.getTracks().forEach(t => t.stop());
            this.screenStream = null;
        }
        // Restore camera track to all peers
        if (this.localStream) {
            const camTrack = this.localStream.getVideoTracks()[0];
            if (camTrack) {
                this.peers.forEach(pc => {
                    const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
                    if (sender) sender.replaceTrack(camTrack);
                });
            }
        }
    },

    removePeer(id) {
        const pc = this.peers.get(id);
        if (pc) { pc.close(); this.peers.delete(id); }
    },

    closeAll() {
        this.peers.forEach(pc => pc.close());
        this.peers.clear();
        if (this.localStream) { this.localStream.getTracks().forEach(t => t.stop()); this.localStream = null; }
        if (this.screenStream) { this.screenStream.getTracks().forEach(t => t.stop()); this.screenStream = null; }
    }
};
