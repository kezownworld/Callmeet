const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const os = require('os');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 5e6 }); // 5MB for file uploads

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.get('/api/create-room', (req, res) => {
    const roomId = uuidv4().substring(0, 8);
    rooms.set(roomId, {
        id: roomId, participants: new Map(), waitingRoom: new Map(),
        chat: [], createdAt: Date.now(), host: null
    });
    console.log(`[ROOM] Created: ${roomId}`);
    res.json({ roomId });
});

app.get('/room/:roomId', (req, res) => res.sendFile(path.join(__dirname, 'public', 'room.html')));

io.on('connection', (socket) => {
    console.log(`[+] Connected: ${socket.id}`);

    socket.on('join-room', ({ roomId, userName }) => {
        console.log(`[JOIN] "${userName}" wants room "${roomId}"`);

        if (!rooms.has(roomId)) {
            rooms.set(roomId, {
                id: roomId, participants: new Map(), waitingRoom: new Map(),
                chat: [], createdAt: Date.now(), host: null
            });
        }

        const room = rooms.get(roomId);
        socket.roomId = roomId;
        socket.userName = userName;

        // First person = host, joins directly
        if (!room.host) {
            room.host = socket.id;
            admitUser(socket, room, true);
        } else {
            // Put in waiting room, notify host
            room.waitingRoom.set(socket.id, { id: socket.id, name: userName });
            socket.emit('waiting-room', { message: 'Waiting for the host to let you in...' });
            // Notify host
            io.to(room.host).emit('user-waiting', { userId: socket.id, userName });
            console.log(`[WAIT] ${userName} in waiting room of ${roomId}`);
        }
    });

    // Host approves user
    socket.on('approve-user', ({ userId }) => {
        const room = rooms.get(socket.roomId);
        if (!room || room.host !== socket.id) return;
        const waiting = room.waitingRoom.get(userId);
        if (!waiting) return;
        room.waitingRoom.delete(userId);
        const waitSocket = io.sockets.sockets.get(userId);
        if (waitSocket) admitUser(waitSocket, room, false);
    });

    // Host denies user
    socket.on('deny-user', ({ userId }) => {
        const room = rooms.get(socket.roomId);
        if (!room || room.host !== socket.id) return;
        room.waitingRoom.delete(userId);
        io.to(userId).emit('denied', { message: 'The host denied your request to join.' });
    });

    // Signaling
    socket.on('offer', ({ to, offer }) => {
        io.to(to).emit('offer', { from: socket.id, offer, userName: socket.userName });
    });
    socket.on('answer', ({ to, answer }) => {
        io.to(to).emit('answer', { from: socket.id, answer });
    });
    socket.on('ice-candidate', ({ to, candidate }) => {
        io.to(to).emit('ice-candidate', { from: socket.id, candidate });
    });

    // Chat (text)
    socket.on('chat-message', ({ roomId, message }) => {
        const room = rooms.get(roomId);
        if (!room) return;
        const msg = { id: uuidv4(), type: 'text', sender: socket.userName, senderId: socket.id, message, timestamp: Date.now() };
        room.chat.push(msg);
        io.to(roomId).emit('chat-message', msg);
    });

    // Chat (file)
    socket.on('chat-file', ({ roomId, fileName, fileType, fileData }) => {
        const room = rooms.get(roomId);
        if (!room) return;
        const msg = { id: uuidv4(), type: 'file', sender: socket.userName, senderId: socket.id, fileName, fileType, fileData, timestamp: Date.now() };
        room.chat.push(msg);
        io.to(roomId).emit('chat-message', msg);
    });

    // Media toggles
    socket.on('toggle-audio', ({ roomId, enabled }) => {
        const room = rooms.get(roomId);
        if (room && room.participants.has(socket.id)) {
            room.participants.get(socket.id).audio = enabled;
            socket.to(roomId).emit('user-toggle-audio', { userId: socket.id, enabled });
        }
    });
    socket.on('toggle-video', ({ roomId, enabled }) => {
        const room = rooms.get(roomId);
        if (room && room.participants.has(socket.id)) {
            room.participants.get(socket.id).video = enabled;
            socket.to(roomId).emit('user-toggle-video', { userId: socket.id, enabled });
        }
    });

    socket.on('screen-share-start', ({ roomId }) => {
        socket.to(roomId).emit('user-screen-share-start', { userId: socket.id, userName: socket.userName });
    });
    socket.on('screen-share-stop', ({ roomId }) => {
        socket.to(roomId).emit('user-screen-share-stop', { userId: socket.id });
    });
    socket.on('raise-hand', ({ roomId, raised }) => {
        const room = rooms.get(roomId);
        if (room && room.participants.has(socket.id)) {
            room.participants.get(socket.id).handRaised = raised;
            io.to(roomId).emit('user-raise-hand', { userId: socket.id, userName: socket.userName, raised });
        }
    });
    socket.on('reaction', ({ roomId, emoji }) => {
        io.to(roomId).emit('user-reaction', { userId: socket.id, userName: socket.userName, emoji });
    });

    socket.on('disconnect', () => {
        console.log(`[-] Disconnected: ${socket.id} (${socket.userName})`);
        const roomId = socket.roomId;
        if (roomId && rooms.has(roomId)) {
            const room = rooms.get(roomId);
            room.participants.delete(socket.id);
            room.waitingRoom.delete(socket.id);
            socket.to(roomId).emit('user-left', { userId: socket.id, userName: socket.userName });

            if (room.participants.size === 0 && room.waitingRoom.size === 0) {
                rooms.delete(roomId);
                console.log(`[ROOM] ${roomId} deleted (empty)`);
            } else if (room.host === socket.id) {
                // Transfer host
                if (room.participants.size > 0) {
                    const next = room.participants.keys().next().value;
                    room.host = next;
                    room.participants.get(next).isHost = true;
                    io.to(roomId).emit('new-host', { userId: next });
                } else {
                    room.host = null;
                }
            }
        }
    });
});

function admitUser(socket, room, isHost) {
    const p = {
        id: socket.id, name: socket.userName, audio: true, video: true,
        handRaised: false, isHost, joinedAt: Date.now()
    };
    room.participants.set(socket.id, p);
    socket.join(room.id);

    const existing = [];
    room.participants.forEach((pp, id) => { if (id !== socket.id) existing.push(pp); });

    socket.emit('room-joined', {
        roomId: room.id, participants: existing, chatHistory: room.chat, isHost
    });
    socket.to(room.id).emit('user-joined', p);
    console.log(`[JOIN] ✓ ${socket.userName} admitted to ${room.id} | Total: ${room.participants.size}`);
}

const PORT = process.env.PORT || 3000;
function getLanIP() {
    const nets = os.networkInterfaces();
    for (const n of Object.keys(nets)) for (const net of nets[n]) if (net.family === 'IPv4' && !net.internal) return net.address;
    return 'localhost';
}

server.listen(PORT, '0.0.0.0', () => {
    const ip = getLanIP();
    console.log(`\n  ✅ ZoomMeet running!\n  PC:    http://localhost:${PORT}\n  Phone: http://${ip}:${PORT}\n`);
});
