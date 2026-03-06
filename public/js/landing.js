// Landing page
document.addEventListener('DOMContentLoaded', () => {
    const newBtn = document.getElementById('new-meeting-btn');
    const joinCode = document.getElementById('join-code');
    const joinBtn = document.getElementById('join-btn');
    const navJoin = document.getElementById('nav-join');
    const modal = document.getElementById('name-modal');
    const closeBtn = document.getElementById('modal-close');
    const nameInput = document.getElementById('user-name');
    const enterBtn = document.getElementById('enter-meeting-btn');
    const vid = document.getElementById('preview-video');
    const placeholder = document.getElementById('preview-placeholder');
    const micToggle = document.getElementById('preview-mic-btn');
    const camToggle = document.getElementById('preview-cam-btn');

    let roomId = null, stream = null, mic = true, cam = true;

    newBtn.addEventListener('click', async () => {
        const res = await fetch('/api/create-room');
        const data = await res.json();
        roomId = data.roomId;
        openModal();
    });

    joinCode.addEventListener('input', () => { joinBtn.disabled = joinCode.value.trim().length < 4; });
    joinCode.addEventListener('keydown', e => { if (e.key === 'Enter' && !joinBtn.disabled) joinBtn.click(); });
    joinBtn.addEventListener('click', () => { roomId = joinCode.value.trim(); if (roomId) openModal(); });
    navJoin.addEventListener('click', e => { e.preventDefault(); joinCode.focus(); });

    function openModal() { modal.classList.add('show'); nameInput.focus(); startCam(); }
    function closeModal() { modal.classList.remove('show'); stopCam(); }
    closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

    nameInput.addEventListener('input', () => { enterBtn.disabled = !nameInput.value.trim(); });
    nameInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !enterBtn.disabled) enterBtn.click(); });

    enterBtn.addEventListener('click', () => {
        const name = nameInput.value.trim();
        if (!name || !roomId) return;
        sessionStorage.setItem('userName', name);
        sessionStorage.setItem('micOn', mic);
        sessionStorage.setItem('camOn', cam);
        stopCam();
        window.location.href = `/room/${roomId}`;
    });

    async function startCam() {
        try {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
            vid.srcObject = stream;
            placeholder.style.display = 'none';
            vid.style.display = 'block';
        } catch { placeholder.style.display = 'flex'; vid.style.display = 'none'; }
    }
    function stopCam() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }

    micToggle.addEventListener('click', () => {
        mic = !mic;
        micToggle.className = `cam-toggle ${mic ? 'on' : 'off'}`;
        micToggle.innerHTML = `<i class="fas fa-microphone${mic ? '' : '-slash'}"></i>`;
        if (stream) stream.getAudioTracks().forEach(t => t.enabled = mic);
    });

    camToggle.addEventListener('click', () => {
        cam = !cam;
        camToggle.className = `cam-toggle ${cam ? 'on' : 'off'}`;
        camToggle.innerHTML = `<i class="fas fa-video${cam ? '' : '-slash'}"></i>`;
        if (stream) stream.getVideoTracks().forEach(t => t.enabled = cam);
        placeholder.style.display = cam ? 'none' : 'flex';
        vid.style.display = cam ? 'block' : 'none';
    });
});
