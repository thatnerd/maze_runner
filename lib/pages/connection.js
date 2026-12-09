// The phone's connection to the server. Messages are JSON. Every message the
// phone sends gets exactly one reply, in order, so request() just matches
// replies to requests first-in first-out. 'world' updates arrive on their own
// and go to the onWorld handler.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ConnectionModule = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LOST = 'The connection to the maze was lost.';

  class Connection {
    constructor(url, WebSocketImpl, handlers = {}) {
      this.url = url;
      this.WebSocketImpl = WebSocketImpl;
      this.handlers = handlers;
      this.pending = [];
      this.isOpen = false;
      this.ws = null;
    }

    connect() {
      return new Promise((resolve, reject) => {
        let opened = false;
        const ws = new this.WebSocketImpl(this.url);
        this.ws = ws;
        ws.onopen = () => { opened = true; this.isOpen = true; resolve(); };
        ws.onerror = () => {
          if (!opened) reject(new Error("Couldn't connect to the maze."));
        };
        ws.onmessage = (event) => this.receive(event.data);
        ws.onclose = () => {
          this.isOpen = false;
          if (!opened) reject(new Error("Couldn't connect to the maze."));
          this.pending.splice(0).forEach((p) => p.reject(new Error(LOST)));
          if (this.handlers.onClose) this.handlers.onClose();
        };
      });
    }

    receive(data) {
      let message;
      try { message = JSON.parse(data); } catch { return; }
      if (!message || typeof message !== 'object') return;
      if (message.type === 'world') {
        if (this.handlers.onWorld) this.handlers.onWorld(message);
        return;
      }
      const waiting = this.pending.shift();
      if (!waiting) return;
      if (message.type === 'error') waiting.reject(new Error(message.message));
      else waiting.resolve(message);
    }

    request(message) {
      if (!this.isOpen) return Promise.reject(new Error(LOST));
      return new Promise((resolve, reject) => {
        this.pending.push({ resolve, reject });
        this.ws.send(JSON.stringify(message));
      });
    }

    close() { if (this.ws) this.ws.close(); }
  }

  return { Connection };
});
