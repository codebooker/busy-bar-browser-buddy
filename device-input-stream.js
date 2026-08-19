const DEFAULT_KEEPALIVE_MS = 20_000;
const DEFAULT_RECONNECT_MS = 2_000;

export function busyStateWebSocketUrl(deviceUrl) {
  const url = new URL(deviceUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/status/ws`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

export function parseBusyInputEvents(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const events = [];
  for (const stateField of fields(bytes)) {
    if (stateField.number !== 2 || stateField.wireType !== 2) continue;
    for (const updateField of fields(stateField.value)) {
      if (updateField.number !== 11 || updateField.wireType !== 2) continue;
      for (const inputField of fields(updateField.value)) {
        if (inputField.wireType !== 2) continue;
        if (inputField.number === 1) {
          const buttonEvent = { type: "button", button: "OK", action: "PRESS" };
          for (const buttonField of fields(inputField.value)) {
            if (buttonField.number === 1 && buttonField.wireType === 0) {
              buttonEvent.button = ["OK", "BACK", "START"][buttonField.value] || "UNKNOWN";
            }
            if (buttonField.number === 2 && buttonField.wireType === 0) {
              buttonEvent.action = buttonField.value === 1 ? "RELEASE" : "PRESS";
            }
          }
          events.push(buttonEvent);
        }
        if (inputField.number === 3) {
          const deltaField = fields(inputField.value).find((field) => field.number === 1 && field.wireType === 0);
          if (!deltaField) continue;
          const delta = zigZagDecode(deltaField.value);
          if (delta) events.push({ type: "encoder", delta });
        }
      }
    }
  }
  return events;
}

function zigZagDecode(value) {
  return (value >>> 1) ^ -(value & 1);
}

export class BusyInputStream {
  constructor({ onInput, onStatus, WebSocketImpl = WebSocket, keepAliveMs = DEFAULT_KEEPALIVE_MS, reconnectMs = DEFAULT_RECONNECT_MS }) {
    this.onInput = onInput;
    this.onStatus = onStatus;
    this.WebSocketImpl = WebSocketImpl;
    this.keepAliveMs = keepAliveMs;
    this.reconnectMs = reconnectMs;
    this.generation = 0;
    this.socket = null;
    this.keepAliveTimer = null;
    this.reconnectTimer = null;
  }

  start(deviceUrl) {
    this.stop();
    const generation = this.generation;
    const url = busyStateWebSocketUrl(deviceUrl);
    this.connect(url, generation);
  }

  stop() {
    this.generation += 1;
    clearInterval(this.keepAliveTimer);
    clearTimeout(this.reconnectTimer);
    this.keepAliveTimer = null;
    this.reconnectTimer = null;
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onerror = null;
      this.socket.onclose = null;
      this.socket.close();
      this.socket = null;
    }
  }

  connect(url, generation) {
    if (generation !== this.generation) return;
    const socket = new this.WebSocketImpl(url);
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      if (generation !== this.generation) return;
      this.onStatus?.({ connected: true, error: null });
      this.enable(socket);
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = setInterval(() => this.enable(socket), this.keepAliveMs);
    };
    socket.onmessage = (event) => {
      if (generation !== this.generation || typeof event.data === "string") return;
      void this.handleData(event.data);
    };
    socket.onerror = () => {
      if (generation === this.generation) this.onStatus?.({ connected: false, error: "BUSY button connection failed" });
    };
    socket.onclose = () => {
      if (generation !== this.generation) return;
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
      this.onStatus?.({ connected: false, error: "BUSY button reconnecting" });
      this.reconnectTimer = setTimeout(() => this.connect(url, generation), this.reconnectMs);
    };
  }

  enable(socket) {
    if (socket.readyState === this.WebSocketImpl.OPEN) socket.send(JSON.stringify({ enable: true }));
  }

  async handleData(data) {
    try {
      const buffer = data instanceof Blob ? await data.arrayBuffer() : data;
      for (const event of parseBusyInputEvents(buffer)) this.onInput?.(event);
    } catch (error) {
      this.onStatus?.({ connected: false, error: String(error?.message || error).slice(0, 120) });
    }
  }
}

function fields(bytes) {
  const result = [];
  let offset = 0;
  while (offset < bytes.length) {
    const key = readVarint(bytes, offset);
    offset = key.offset;
    const number = key.value >>> 3;
    const wireType = key.value & 7;
    if (!number) throw new Error("Invalid protobuf field");
    if (wireType === 0) {
      const value = readVarint(bytes, offset);
      offset = value.offset;
      result.push({ number, wireType, value: value.value });
    } else if (wireType === 1) {
      offset += 8;
    } else if (wireType === 2) {
      const length = readVarint(bytes, offset);
      offset = length.offset;
      const end = offset + length.value;
      if (end > bytes.length) throw new Error("Truncated protobuf field");
      result.push({ number, wireType, value: bytes.subarray(offset, end) });
      offset = end;
    } else if (wireType === 5) {
      offset += 4;
    } else {
      throw new Error(`Unsupported protobuf wire type ${wireType}`);
    }
    if (offset > bytes.length) throw new Error("Truncated protobuf message");
  }
  return result;
}

function readVarint(bytes, start) {
  let value = 0;
  let shift = 0;
  let offset = start;
  while (offset < bytes.length && shift < 35) {
    const byte = bytes[offset++];
    value += (byte & 0x7f) * (2 ** shift);
    if (!(byte & 0x80)) return { value, offset };
    shift += 7;
  }
  throw new Error("Invalid protobuf varint");
}
