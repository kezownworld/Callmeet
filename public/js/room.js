// Room orchestration with host approval, share link, theme toggle
document.addEventListener('DOMContentLoaded', async () => {
    const roomId = window.location.pathname.split('/').pop();
    let userName = sessionStorage.getItem('userName') || '';
    const micOn = sessionStorage.getItem('micOn') !== 'false';
    const camOn = sessionStorage.getItem('camOn') !== 'false';
    if (!roomId) { window.location.href = '/'; return; }

    let isMicOn = micOn, isCamOn = camOn, isSharing = false, handUp = false, isHost = false, sec = 0;
    const ppl = new Map();
    const waitingUsers = new Map();

    const $ = id => document.getElementById(id);
    const grid = $('video-grid');
    const localVid = $('local-video');
    const localAva = $('local-avatar');
    const localLetter = $('local-avatar-letter');
    const localName = $('local-name');
    const localMicInd = $('local-mic-indicator');

    // Theme toggle
    const savedTheme = localStorage.getItem('theme') || 'dark';
    if (savedTheme === 'light') document.documentElement.setAttribute('data-theme', 'light');
    $('theme-toggle').addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'light' ? '' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('theme', next || 'dark');
        $('theme-toggle').querySelector('i').className = next === 'light' ? 'fas fa-sun' : 'fas fa-moon';
    });
    if (savedTheme === 'light') $('theme-toggle').querySelector('i').className = 'fas fa-sun';

    const socket = io();

    // ----- NAME ENTRY GATE -----
    // If user already has a name (came from landing page), skip the name screen
    if (userName) {
        $('name-screen').style.display = 'none';
        startMeeting(userName);
    } else {
        // Show name entry screen
        $('name-screen').style.display = 'flex';
        const nameInput = $('room-name-input');
        const nameBtn = $('room-name-btn');
        nameInput.focus();
        nameInput.addEventListener('input', () => { nameBtn.disabled = !nameInput.value.trim(); });
        nameInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !nameBtn.disabled) nameBtn.click(); });
        nameBtn.addEventListener('click', () => {
            userName = nameInput.value.trim();
            if (!userName) return;
            sessionStorage.setItem('userName', userName);
            $('name-screen').style.display = 'none';
            startMeeting(userName);
        });
    }

    async function startMeeting(name) {
        userName = name;
        $('meeting-id-display').textContent = roomId;
        localLetter.textContent = userName.charAt(0).toUpperCase();
        localName.textContent = userName + ' (You)';

        // Local media
        const localStream = await WebRTCManager.initLocalStream(micOn, camOn);
        if (localStream) {
            localVid.srcObject = localStream;
            if (!camOn) { localAva.style.display = 'flex'; localVid.style.display = 'none'; }
            if (!micOn) { localMicInd.style.display = 'flex'; $('mic-btn').classList.add('muted'); $('mic-btn').classList.remove('on'); $('mic-btn').querySelector('i').className = 'fas fa-microphone-slash'; }
        } else { localAva.style.display = 'flex'; localVid.style.display = 'none'; }

        WebRTCManager.onRemoteStream = (pid, stream) => {
            const v = document.getElementById(`video-${pid}`); if (v) v.srcObject = stream;
        };
        WebRTCManager.onScreenShareEnded = () => {
            isSharing = false; $('screen-share-btn').classList.remove('sharing');
            socket.emit('screen-share-stop', { roomId });
            if (WebRTCManager.localStream) { localVid.srcObject = WebRTCManager.localStream; localVid.style.transform = 'scaleX(-1)'; }
        };

        // NOW join the room
        socket.emit('join-room', { roomId, userName });
    }

    // Waiting room
    socket.on('waiting-room', () => {
        $('waiting-screen').style.display = 'flex';
        $('room-wrap').style.display = 'none';
    });

    socket.on('denied', () => {
        $('waiting-screen').style.display = 'none';
        $('denied-screen').style.display = 'flex';
    });

    // Host: user waiting approval
    socket.on('user-waiting', ({ userId, userName: name }) => {
        waitingUsers.set(userId, { id: userId, name, time: Date.now() });
        refreshWaitingList();

        // Also show toast notification
        UI.showToast(`${name} is waiting to join`, 'fa-clock');

        // Show waiting tab if host
        if (isHost) {
            $('tab-waiting').style.display = 'flex';
            // Auto-open side panel to waiting tab if not open
            if ($('side-panel').style.display === 'none' || !$('side-panel').style.display) {
                $('side-panel').style.display = 'flex';
            }
            switchTab('waiting');
        }
    });

    // Admitted!
    socket.on('room-joined', async (data) => {
        $('waiting-screen').style.display = 'none';
        $('room-wrap').style.display = 'flex';
        isHost = data.isHost;

        ppl.set(socket.id, { id: socket.id, name: userName, audio: isMicOn, video: isCamOn, isHost, handRaised: false });
        Chat.init(socket, roomId, socket.id);
        if (data.chatHistory.length) Chat.loadHistory(data.chatHistory);

        for (const p of data.participants) {
            ppl.set(p.id, p); addTile(p);
            WebRTCManager.createPeerConnection(p.id, socket);
            await WebRTCManager.createOffer(p.id, socket);
        }
        refreshPpl(); UI.updateGridLayout();

        // Show share modal for host and waiting tab
        if (isHost) {
            showShareModal();
            $('tab-waiting').style.display = 'flex';
        }
    });

    socket.on('user-joined', p => {
        ppl.set(p.id, p); addTile(p);
        WebRTCManager.createPeerConnection(p.id, socket);
        refreshPpl(); UI.updateGridLayout();
        UI.showToast(`${p.name} joined`, 'fa-user-plus');
    });

    socket.on('user-left', ({ userId, userName: n }) => {
        ppl.delete(userId); removeTile(userId);
        WebRTCManager.removePeer(userId);
        refreshPpl(); UI.updateGridLayout();
        UI.showToast(`${n || 'Someone'} left`, 'fa-user-minus');
    });

    // Signaling
    socket.on('offer', async ({ from, offer, userName: pn }) => {
        if (!ppl.has(from)) { ppl.set(from, { id: from, name: pn || 'Guest', audio: true, video: true, isHost: false, handRaised: false }); addTile(ppl.get(from)); refreshPpl(); UI.updateGridLayout(); }
        await WebRTCManager.handleOffer(from, offer, socket);
    });
    socket.on('answer', async ({ from, answer }) => await WebRTCManager.handleAnswer(from, answer));
    socket.on('ice-candidate', async ({ from, candidate }) => await WebRTCManager.addIceCandidate(from, candidate));

    // State sync
    socket.on('user-toggle-audio', ({ userId, enabled }) => {
        if (ppl.has(userId)) { ppl.get(userId).audio = enabled; const i = document.getElementById(`mic-ind-${userId}`); if (i) i.style.display = enabled ? 'none' : 'flex'; refreshPpl(); }
    });
    socket.on('user-toggle-video', ({ userId, enabled }) => {
        if (ppl.has(userId)) { ppl.get(userId).video = enabled; const a = document.getElementById(`avatar-${userId}`); const v = document.getElementById(`video-${userId}`); if (a) a.style.display = enabled ? 'none' : 'flex'; if (v) v.style.display = enabled ? 'block' : 'none'; refreshPpl(); }
    });
    socket.on('user-raise-hand', ({ userId, userName: n, raised }) => {
        if (ppl.has(userId)) ppl.get(userId).handRaised = raised;
        const h = document.getElementById(`hand-${userId}`); if (h) h.style.display = raised ? 'block' : 'none';
        if (raised) UI.showToast(`${n} raised hand ✋`, 'fa-hand');
    });
    socket.on('user-reaction', ({ emoji }) => UI.showFloatingReaction(emoji));
    socket.on('user-screen-share-start', ({ userName: n }) => UI.showToast(`${n} sharing screen`, 'fa-desktop'));
    socket.on('user-screen-share-stop', () => UI.showToast('Screen sharing stopped', 'fa-desktop'));
    socket.on('new-host', ({ userId }) => {
        if (userId === socket.id) { isHost = true; UI.showToast('You are now the host', 'fa-crown'); }
        ppl.forEach(p => p.isHost = p.id === userId); refreshPpl();
    });

    // Controls
    $('mic-btn').addEventListener('click', () => {
        isMicOn = !isMicOn; WebRTCManager.toggleAudio(isMicOn);
        socket.emit('toggle-audio', { roomId, enabled: isMicOn });
        $('mic-btn').classList.toggle('on', isMicOn); $('mic-btn').classList.toggle('muted', !isMicOn);
        $('mic-btn').querySelector('i').className = `fas fa-microphone${isMicOn ? '' : '-slash'}`;
        localMicInd.style.display = isMicOn ? 'none' : 'flex';
        if (ppl.has(socket.id)) ppl.get(socket.id).audio = isMicOn; refreshPpl();
    });
    $('cam-btn').addEventListener('click', () => {
        isCamOn = !isCamOn; WebRTCManager.toggleVideo(isCamOn);
        socket.emit('toggle-video', { roomId, enabled: isCamOn });
        $('cam-btn').classList.toggle('on', isCamOn); $('cam-btn').classList.toggle('muted', !isCamOn);
        $('cam-btn').querySelector('i').className = `fas fa-video${isCamOn ? '' : '-slash'}`;
        localAva.style.display = isCamOn ? 'none' : 'flex'; localVid.style.display = isCamOn ? 'block' : 'none';
        if (ppl.has(socket.id)) ppl.get(socket.id).video = isCamOn; refreshPpl();
    });
    $('screen-share-btn').addEventListener('click', async () => {
        if (!isSharing) {
            const stream = await WebRTCManager.startScreenShare();
            if (stream) { isSharing = true; $('screen-share-btn').classList.add('sharing'); socket.emit('screen-share-start', { roomId }); localVid.srcObject = stream; localVid.style.transform = 'none'; }
        } else {
            isSharing = false; WebRTCManager.stopScreenShare(); $('screen-share-btn').classList.remove('sharing');
            socket.emit('screen-share-stop', { roomId });
            if (WebRTCManager.localStream) { localVid.srcObject = WebRTCManager.localStream; localVid.style.transform = 'scaleX(-1)'; }
        }
    });
    $('hand-btn').addEventListener('click', () => {
        handUp = !handUp; $('hand-btn').classList.toggle('raised', handUp);
        socket.emit('raise-hand', { roomId, raised: handUp });
        const h = $('hand-local'); if (h) h.style.display = handUp ? 'block' : 'none';
    });

    const picker = $('reactions-picker');
    $('reaction-btn').addEventListener('click', e => { e.stopPropagation(); picker.style.display = picker.style.display === 'flex' ? 'none' : 'flex'; });
    document.querySelectorAll('.re').forEach(b => b.addEventListener('click', () => {
        socket.emit('reaction', { roomId, emoji: b.dataset.emoji }); UI.showFloatingReaction(b.dataset.emoji); picker.style.display = 'none';
    }));
    document.addEventListener('click', e => { if (!picker.contains(e.target) && e.target !== $('reaction-btn')) picker.style.display = 'none'; });

    $('chat-btn').addEventListener('click', () => { UI.togglePanel('chat'); Chat.setOpen($('side-panel').style.display !== 'none'); });
    $('participants-btn').addEventListener('click', () => UI.togglePanel('participants'));
    $('tab-chat').addEventListener('click', () => switchTab('chat'));
    $('tab-participants').addEventListener('click', () => switchTab('participants'));
    $('tab-waiting').addEventListener('click', () => switchTab('waiting'));

    $('leave-btn').addEventListener('click', () => $('leave-modal').style.display = 'flex');
    $('cancel-leave').addEventListener('click', () => $('leave-modal').style.display = 'none');
    $('confirm-leave').addEventListener('click', () => { WebRTCManager.closeAll(); socket.disconnect(); window.location.href = '/'; });

    $('copy-meeting-id').addEventListener('click', copyLink);

    // --- Pin / Spotlight (CSS-only, no DOM moves) ---
    let pinnedId = null;

    $('gallery-view-btn').addEventListener('click', () => {
        $('gallery-view-btn').classList.add('active');
        $('speaker-view-btn').classList.remove('active');
        unpinAll();
    });
    $('speaker-view-btn').addEventListener('click', () => {
        $('speaker-view-btn').classList.add('active');
        $('gallery-view-btn').classList.remove('active');
        pinTile('local-tile');
    });

    function pinTile(tileId) {
        const tile = document.getElementById(tileId);
        if (!tile) return;

        // Toggle: click same tile again to unpin
        if (pinnedId === tileId) { unpinAll(); return; }

        // Remove old pin
        grid.querySelectorAll('.vtile.pinned').forEach(t => t.classList.remove('pinned'));

        pinnedId = tileId;
        grid.classList.add('has-pinned');
        tile.classList.add('pinned');

        $('gallery-view-btn').classList.remove('active');
        $('speaker-view-btn').classList.add('active');
    }

    function unpinAll() {
        pinnedId = null;
        grid.classList.remove('has-pinned');
        grid.querySelectorAll('.vtile.pinned').forEach(t => t.classList.remove('pinned'));
        UI.updateGridLayout();
        $('gallery-view-btn').classList.add('active');
        $('speaker-view-btn').classList.remove('active');
    }

    // Click any tile to pin/unpin
    grid.addEventListener('click', e => {
        const tile = e.target.closest('.vtile');
        if (!tile) return;
        pinTile(tile.id);
    });

    // --- Camera Flip (mobile) ---
    $('flip-cam-btn').addEventListener('click', async (e) => {
        e.stopPropagation(); // Don't trigger pin
        const newTrack = await WebRTCManager.flipCamera();
        if (newTrack && WebRTCManager.localStream) {
            localVid.srcObject = WebRTCManager.localStream;
            // Rear camera should not be mirrored
            localVid.style.transform = WebRTCManager.facingMode === 'environment' ? 'none' : 'scaleX(-1)';
        }
    });

    // Share modal
    function showShareModal() {
        const link = `${location.origin}/room/${roomId}`;
        $('share-link-input').value = link;
        $('share-code-display').textContent = roomId;
        $('share-modal').style.display = 'flex';
    }
    $('share-modal-close').addEventListener('click', () => $('share-modal').style.display = 'none');
    $('share-modal').addEventListener('click', e => { if (e.target === $('share-modal')) $('share-modal').style.display = 'none'; });
    $('copy-share-btn').addEventListener('click', () => {
        copyLink();
        $('copy-share-btn').innerHTML = '<i class="fas fa-check"></i> Copied!';
        setTimeout(() => $('copy-share-btn').innerHTML = '<i class="fas fa-copy"></i> Copy', 2000);
    });

    function copyLink() {
        navigator.clipboard.writeText(`${location.origin}/room/${roomId}`).then(() => UI.showToast('Link copied!', 'fa-check'));
    }

    setInterval(() => { sec++; $('meeting-timer').textContent = UI.formatTime(sec); }, 1000);

    function addTile(p) {
        const tile = UI.createVideoTile(p.id, p.name);
        // Always insert before thumb-row (which stays at end)
        const thumbRow = $('thumb-row');
        grid.insertBefore(tile, thumbRow);
        if (!p.video) { const a = document.getElementById(`avatar-${p.id}`); const v = document.getElementById(`video-${p.id}`); if (a) a.style.display = 'flex'; if (v) v.style.display = 'none'; }
        if (!p.audio) { const i = document.getElementById(`mic-ind-${p.id}`); if (i) i.style.display = 'flex'; }
    }
    function removeTile(id) {
        const t = document.getElementById(`tile-${id}`);
        if (t) t.remove();
        if (pinnedId === `tile-${id}`) unpinAll();
    }
    function refreshPpl() { UI.updateParticipantsList(Array.from(ppl.values())); }

    window.addEventListener('beforeunload', () => { WebRTCManager.closeAll(); socket.disconnect(); });

    // Waiting room list management
    function refreshWaitingList() {
        const list = $('waiting-list');
        const empty = $('waiting-empty');
        list.innerHTML = '';

        if (waitingUsers.size === 0) {
            list.appendChild(empty || createEmpty());
            $('waiting-count').textContent = '0';
            return;
        }

        $('waiting-count').textContent = waitingUsers.size;
        waitingUsers.forEach((u) => {
            const item = document.createElement('div');
            item.className = 'wl-item';
            item.id = `wl-${u.id}`;
            const elapsed = Math.floor((Date.now() - u.time) / 1000);
            const timeStr = elapsed < 60 ? 'Just now' : `${Math.floor(elapsed / 60)}m ago`;
            item.innerHTML = `
                <div class="wl-ava">${u.name.charAt(0).toUpperCase()}</div>
                <div class="wl-info"><div class="wl-name">${u.name}</div><div class="wl-time">${timeStr}</div></div>
                <div class="wl-btns">
                    <button class="wl-btn admit">Admit</button>
                    <button class="wl-btn deny">Deny</button>
                </div>`;
            item.querySelector('.admit').addEventListener('click', () => {
                socket.emit('approve-user', { userId: u.id });
                waitingUsers.delete(u.id);
                refreshWaitingList();
            });
            item.querySelector('.deny').addEventListener('click', () => {
                socket.emit('deny-user', { userId: u.id });
                waitingUsers.delete(u.id);
                refreshWaitingList();
            });
            list.appendChild(item);
        });
    }

    function createEmpty() {
        const d = document.createElement('div');
        d.className = 'chat-empty';
        d.id = 'waiting-empty';
        d.innerHTML = '<i class="fas fa-check-circle"></i><p>No one is waiting</p>';
        return d;
    }

    function switchTab(tab) {
        $('chat-panel').style.display = tab === 'chat' ? 'flex' : 'none';
        $('participants-panel').style.display = tab === 'participants' ? 'flex' : 'none';
        $('waiting-panel').style.display = tab === 'waiting' ? 'flex' : 'none';
        $('tab-chat').classList.toggle('active', tab === 'chat');
        $('tab-participants').classList.toggle('active', tab === 'participants');
        $('tab-waiting').classList.toggle('active', tab === 'waiting');
        Chat.setOpen(tab === 'chat');
    }
});
