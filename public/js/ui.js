// UI helpers
const UI = {
  createVideoTile(userId, userName) {
    const tile = document.createElement('div');
    tile.className = 'vtile';
    tile.id = `tile-${userId}`;
    tile.dataset.uid = userId;
    const initial = userName.charAt(0).toUpperCase();
    tile.innerHTML = `
      <video id="video-${userId}" autoplay playsinline></video>
      <div class="vtile-ava" id="avatar-${userId}" style="display:none;"><span>${initial}</span></div>
      <div class="vtile-bar">
        <span class="vtile-name">${userName}</span>
        <span class="vtile-mic" id="mic-ind-${userId}" style="display:none;"><i class="fas fa-microphone-slash"></i></span>
      </div>
      <div class="vtile-hand" id="hand-${userId}" style="display:none;">✋</div>
    `;
    return tile;
  },

  updateGridLayout() {
    const grid = document.getElementById('video-grid');
    grid.dataset.count = Math.min(grid.querySelectorAll('.vtile').length, 9);
  },

  showToast(msg, icon = 'fa-info-circle') {
    const c = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `<i class="fas ${icon}"></i><span>${msg}</span>`;
    c.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  },

  showFloatingReaction(emoji) {
    const c = document.getElementById('floating-reactions');
    const e = document.createElement('div');
    e.className = 'float-emoji';
    e.textContent = emoji;
    e.style.left = Math.random() * 50 + 'px';
    c.appendChild(e);
    setTimeout(() => e.remove(), 2500);
  },

  updateParticipantsList(participants) {
    const list = document.getElementById('participants-list');
    list.innerHTML = '';
    participants.forEach(p => {
      const el = document.createElement('div');
      el.className = 'ppl-item';
      el.innerHTML = `
        <div class="ppl-ava">${p.name.charAt(0).toUpperCase()}</div>
        <div class="ppl-info"><div class="ppl-name">${p.name} ${p.isHost ? '<span class="host-tag">Host</span>' : ''}</div></div>
        <div class="ppl-status">
          <span class="ppl-st ${p.audio ? '' : 'off'}"><i class="fas ${p.audio ? 'fa-microphone' : 'fa-microphone-slash'}"></i></span>
          <span class="ppl-st ${p.video ? '' : 'off'}"><i class="fas ${p.video ? 'fa-video' : 'fa-video-slash'}"></i></span>
        </div>`;
      list.appendChild(el);
    });
    const badge = document.getElementById('participants-count');
    if (badge) badge.textContent = participants.length;
  },

  formatTime(s) {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  },

  togglePanel(name) {
    const sp = document.getElementById('side-panel');
    const cp = document.getElementById('chat-panel');
    const pp = document.getElementById('participants-panel');
    const tc = document.getElementById('tab-chat');
    const tp = document.getElementById('tab-participants');

    if (sp.style.display === 'none' || !sp.style.display) {
      sp.style.display = 'flex';
    } else if ((name === 'chat' && cp.style.display !== 'none') || (name === 'participants' && pp.style.display !== 'none')) {
      sp.style.display = 'none'; return;
    }
    if (name === 'chat') { cp.style.display = 'flex'; pp.style.display = 'none'; tc.classList.add('active'); tp.classList.remove('active'); }
    else { cp.style.display = 'none'; pp.style.display = 'flex'; tc.classList.remove('active'); tp.classList.add('active'); }
  }
};
