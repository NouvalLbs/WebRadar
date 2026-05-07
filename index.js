const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const API_KEY = process.env.API_KEY || 'changeme-secret-key-here';
const PORT = process.env.PORT || 3001;
const ENTITY_TTL_MS = 8000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json({ limit: '256kb' }));

const clients = {};

function pruneStale() {
    const now = Date.now();
    let changed = false;
    for (const id of Object.keys(clients)) {
        if (now - clients[id].lastSeen > ENTITY_TTL_MS) {
            delete clients[id];
            changed = true;
            console.log(`[prune] client offline: ${id}`);
        }
    }
    if (changed) broadcast();
}

function broadcast() {
    io.emit('update', { clients });
}

setInterval(pruneStale, 2000);

app.get('/health', (_req, res) => res.json({ ok: true }));

app.post('/api/push', (req, res) => {
    const key = req.headers['x-api-key'];
    if (key !== API_KEY) return res.status(401).json({ error: 'unauthorized' });

    const { clientId, player, entities } = req.body;
    if (!clientId || !player) return res.status(400).json({ error: 'missing clientId or player' });

    clients[clientId] = {
        player,
        entities: Array.isArray(entities) ? entities.slice(0, 600) : [],
        lastSeen: Date.now(),
    };

    broadcast();
    res.json({ ok: true });
});

io.on('connection', (socket) => {
    console.log(`[ws] client connected: ${socket.id}`);
    socket.emit('update', { clients });
    socket.on('disconnect', () => console.log(`[ws] client disconnected: ${socket.id}`));
});

server.listen(PORT, () => console.log(`[radar-server] listening on :${PORT}`));
