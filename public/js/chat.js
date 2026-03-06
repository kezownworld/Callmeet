// Chat with file support
const Chat = {
    socket: null, roomId: null, myId: null, unread: 0, open: false,

    init(socket, roomId, myId) {
        this.socket = socket; this.roomId = roomId; this.myId = myId;
        const input = document.getElementById('chat-input');
        const send = document.getElementById('chat-send-btn');
        const attachBtn = document.getElementById('attach-btn');
        const fileInput = document.getElementById('file-input');

        input.addEventListener('keydown', e => {
            if (e.key === 'Enter' && input.value.trim()) { this.sendText(input.value.trim()); input.value = ''; }
        });
        send.addEventListener('click', () => {
            if (input.value.trim()) { this.sendText(input.value.trim()); input.value = ''; }
        });

        attachBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', () => {
            const file = fileInput.files[0];
            if (!file) return;
            if (file.size > 4 * 1024 * 1024) { alert('File too large (max 4MB)'); fileInput.value = ''; return; }
            const reader = new FileReader();
            reader.onload = () => {
                this.socket.emit('chat-file', {
                    roomId: this.roomId,
                    fileName: file.name,
                    fileType: file.type,
                    fileData: reader.result
                });
                fileInput.value = '';
            };
            reader.readAsDataURL(file);
        });

        this.socket.on('chat-message', msg => {
            this.addMsg(msg);
            if (msg.senderId !== this.myId && !this.open) { this.unread++; this.badges(); }
        });
    },

    sendText(m) { this.socket.emit('chat-message', { roomId: this.roomId, message: m }); },

    addMsg(msg) {
        const c = document.getElementById('chat-messages');
        const em = c.querySelector('.chat-empty'); if (em) em.remove();
        const self = msg.senderId === this.myId;
        const t = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const el = document.createElement('div');
        el.className = `chat-msg ${self ? 'self' : ''}`;

        let body = '';
        if (msg.type === 'file') {
            if (msg.fileType && msg.fileType.startsWith('image/')) {
                body = `<div class="chat-file-preview"><img src="${msg.fileData}" alt="${this.esc(msg.fileName)}"></div>`;
            } else {
                body = `<a class="chat-file-attach" href="${msg.fileData}" download="${this.esc(msg.fileName)}">
          <i class="fas fa-file"></i>
          <span class="chat-file-name">${this.esc(msg.fileName)}</span>
          <span class="chat-file-dl">Download</span>
        </a>`;
            }
        } else {
            body = `<div class="chat-msg-text">${this.esc(msg.message)}</div>`;
        }

        el.innerHTML = `<div class="chat-msg-head"><span class="chat-msg-sender">${self ? 'You' : msg.sender}</span><span class="chat-msg-time">${t}</span></div>${body}`;
        c.appendChild(el);
        c.scrollTop = c.scrollHeight;
    },

    loadHistory(msgs) { msgs.forEach(m => this.addMsg(m)); },
    setOpen(o) { this.open = o; if (o) { this.unread = 0; this.badges(); } },
    badges() {
        const b1 = document.getElementById('chat-badge'), b2 = document.getElementById('chat-control-badge');
        if (this.unread > 0) { b1.textContent = this.unread; b1.style.display = 'inline-flex'; b2.textContent = this.unread; b2.style.display = 'flex'; }
        else { b1.style.display = 'none'; b2.style.display = 'none'; }
    },
    esc(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
};
