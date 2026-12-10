// frontend/src/services/socketService.js
import { io } from 'socket.io-client';

// CHANGED: read the current user from localStorage instead of importing
// authService. socketService runs outside React's tree (it's a singleton
// that survives route changes), so it can't use useSelector. localStorage
// is the canonical store that authSlice writes to on login/logout, so
// reading it here is safe as long as we re-read on connect and reconnect.
function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

function readStoredToken() {
  return localStorage.getItem('token');
}

class SocketService {
  constructor() {
    this.socket = null;
    this.listeners = {};
    this.connected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;      // CHANGED: bumped from 5
    this.userId = null;
    this.role = null;
    this.connectionTimeout = null;
    this.isConnecting = false;

    // CHANGED: freshness guards
    this.lastPongAt = 0;                 // updated by server's pong reply
    this.heartbeatInterval = null;       // pings every 25s
    this.visibilityHandler = null;       // re-connect on tab focus
  }

  connect() {
    if (this.isConnecting) {
      console.log('🔌 Connection already in progress');
      return;
    }
    if (this.socket && this.socket.connected) {
      console.log('🔌 Socket already connected');
      // CHANGED: re-authenticate on every explicit connect() call, in case
      // the user changed while the socket was live (e.g. logged out and
      // back in as a different role).
      this._sendAuth();
      return;
    }

    // CHANGED: re-read token + user every connect attempt. The old code
    // captured these once and never updated them; on logout/login the
    // stale userId/role would be sent to the server.
    const token = readStoredToken();
    if (!token) {
      console.warn('🔌 No token found, cannot connect socket');
      return;
    }
    const user = readStoredUser();
    if (user) {
      this.userId = user.id;
      this.role = user.role;
    } else {
      console.warn('🔌 No stored user, cannot connect socket');
      return;
    }

    const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
    console.log('🔌 Connecting to socket...');
    this.isConnecting = true;

    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }

    this.socket = io(API_URL, {
      query: { token },
      // CHANGED: keep both transports in the default order. socket.io
      // already falls back to polling if websocket fails; removing the
      // custom 'polling-only' fallback below removes a fragile hack.
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: this.maxReconnectAttempts,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,        // CHANGED: gentler cap, less thundering herd
      randomizationFactor: 0.5,          // CHANGED: jitter to avoid sync reconnects
      timeout: 20000,
      forceNew: true,
    });

    this.socket.on('connect', () => this._handleConnect());
    this.socket.on('disconnect', (reason) => this._handleDisconnect(reason));
    this.socket.on('connect_error', (error) => this._handleConnectError(error));
    this.socket.on('reconnect_attempt', (attempt) => {
      // CHANGED: log + re-read token before each attempt. The axios
      // interceptor may have refreshed the token while we were offline.
      this.reconnectAttempts = attempt;
      console.log(`🔌 Reconnect attempt ${attempt}/${this.maxReconnectAttempts}`);
      if (this.socket) {
        this.socket.io.opts.query = { token: readStoredToken() };
      }
    });
    this.socket.on('reconnect', () => this._handleReconnect());

    // CHANGED: server pong for stale-connection detection
    this.socket.on('pong', () => { this.lastPongAt = Date.now(); });

    // Forward server pushes to local listeners (unchanged set)
    this.socket.on('rider_location_update', (d) => this._emitEvent('rider_location_update', d));
    this.socket.on('all_rider_locations', (d) => this._emitEvent('all_rider_locations', d));
    this.socket.on('rider_offline', (d) => this._emitEvent('rider_offline', d));
    this.socket.on('new_notification', (d) => this._emitEvent('new_notification', d));
    this.socket.on('authenticate_response', (d) => this._emitEvent('authenticate_response', d));

    // Forward any other registered listeners
    Object.keys(this.listeners).forEach((event) => {
      if (
        this.socket &&
        ![
          'rider_location_update', 'all_rider_locations', 'rider_offline',
          'new_notification', 'authenticate_response', 'pong',
        ].includes(event)
      ) {
        this.socket.on(event, this.listeners[event]);
      }
    });

    this._startHeartbeat();
    this._installVisibilityHandler();
  }

  // CHANGED: send 'authenticate' with the current user/role every time we
  // (re)connect, rather than only on initial connect.
  _sendAuth() {
    if (!this.socket || !this.socket.connected) return;
    const user = readStoredUser();
    if (!user) return;
    this.userId = user.id;
    this.role = user.role;
    this.socket.emit('authenticate', {
      user_id: this.userId,
      role: this.role,
    });
  }

  _handleConnect() {
    console.log('🔌 Socket connected successfully');
    this.connected = true;
    this.isConnecting = false;
    this.reconnectAttempts = 0;
    this.lastPongAt = Date.now();
    this._sendAuth();
  }

  _handleDisconnect(reason) {
    console.log('🔌 Socket disconnected:', reason);
    this.connected = false;
    this.isConnecting = false;
    this._stopHeartbeat();
    // CHANGED: socket.io will auto-reconnect for non-"io client disconnect"
    // reasons. For a manual disconnect (we called socket.disconnect()), the
    // 'disconnect' event fires with reason 'io client disconnect' and we
    // should NOT auto-reconnect.
  }

  _handleConnectError(error) {
    console.error('🔌 Socket connection error:', error.message);
    this.connected = false;
    this.isConnecting = false;
    this.reconnectAttempts++;
    // CHANGED: removed the "polling-only" fallback hack. socket.io retries
    // on its own with the configured reconnectionAttempts, and the
    // randomizationFactor prevents thundering herds. If the user's network
    // is truly unusable, reconnect exhaustion is the right outcome.
  }

  _handleReconnect() {
    console.log('🔌 Socket reconnected');
    this.connected = true;
    this.isConnecting = false;
    this.reconnectAttempts = 0;
    this.lastPongAt = Date.now();
    this._sendAuth();
    // Notify listeners so they can resync state (e.g. refetch dashboard).
    this._emitEvent('socket_reconnected', { at: Date.now() });
  }

  // CHANGED: heartbeat — if the socket says "connected" but we haven't
  // received a 'pong' in >60s, force a reconnect. On phones, the OS can
  // suspend JS execution and the socket's TCP connection dies without a
  // 'disconnect' event. This is the standard defense.
  _startHeartbeat() {
    this._stopHeartbeat();
    this.heartbeatInterval = setInterval(() => {
      if (!this.socket || !this.socket.connected) return;
      const sinceLastPong = Date.now() - this.lastPongAt;
      if (sinceLastPong > 60_000) {
        console.warn(`🔌 Stale socket (${Math.round(sinceLastPong / 1000)}s since pong) — forcing reconnect`);
        try {
          this.socket.disconnect();
          this.socket.connect();
        } catch (e) {
          console.error('🔌 Forced reconnect failed:', e);
        }
        this.lastPongAt = Date.now();
        return;
      }
      // Send a ping; the server is expected to reply 'pong'.
      // If your server doesn't implement that, this still keeps the
      // TCP connection warm via a lightweight emit.
      try { this.socket.emit('ping'); } catch {}
    }, 25_000);
  }

  _stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  // CHANGED: re-connect immediately when the tab becomes visible again.
  // Mobile OSes suspend background tabs; when the user comes back, the
  // socket may be dead. This wakes it immediately instead of waiting for
  // the next heartbeat tick.
  _installVisibilityHandler() {
    if (this.visibilityHandler) return;
    this.visibilityHandler = () => {
      if (document.visibilityState === 'visible' && this.socket) {
        if (!this.socket.connected) {
          console.log('🔌 Tab visible, socket dead — reconnecting');
          this.socket.connect();
        } else {
          // Re-sync in case messages were missed while hidden.
          this._emitEvent('socket_reconnected', { at: Date.now() });
        }
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  _emitEvent(event, data) {
    const listeners = this.listeners[event] || [];
    listeners.forEach((callback) => {
      try {
        callback(data);
      } catch (error) {
        console.error(`Error in event listener for ${event}:`, error);
      }
    });
  }

  disconnect() {
    this._stopHeartbeat();
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.connected = false;
      this.isConnecting = false;
    }
  }

  on(event, callback) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
    if (this.socket) this.socket.on(event, callback);
  }

  off(event) {
    delete this.listeners[event];
    if (this.socket) this.socket.off(event);
  }

  emit(event, data) {
    if (this.socket && this.socket.connected) {
      this.socket.emit(event, data);
      return true;
    }
    console.warn('🔌 Socket not connected, unable to emit:', event);
    return false;
  }

  isConnected() {
    return this.connected && this.socket && this.socket.connected;
  }

  // Rider methods
  updateLocation(latitude, longitude, status = 'online', speed = 0) {
    return this.emit('update_location', {
      user_id: this.userId,
      latitude, longitude, status, speed,
    });
  }

  updateRiderStatus(status) {
    return this.emit('rider_status_update', { status });
  }

  // Admin methods
  getAllRiders() {
    if (this.role !== 'admin') {
      console.warn('Only admins can get all riders');
      return false;
    }
    return this.emit('get_all_riders', {});
  }
}

export const socketService = new SocketService();

if (typeof window !== 'undefined') {
  window.socketService = socketService;
}