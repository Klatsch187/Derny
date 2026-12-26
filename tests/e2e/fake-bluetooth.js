/**
 * Stands in for navigator.bluetooth, with a KICKR, a heart rate strap and a COROS watch that behave like the
 * real ones at the byte level. It is as strict as Chrome and the trainer are:
 *  - the picker only opens from a tap, and only lists what fits the filters
 *  - a page only gets to services it has named in its request
 *  - one GATT operation at a time per device
 *  - no replies until indications are on, no control until it was requested
 *  - every connection hands out new characteristic objects; old ones are dead
 *
 * `window.fake` lets tests pedal, stop, drop the connection and read what was sent.
 */
(() => {
  const uuid = (n) => (typeof n === 'number' ? `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb` : n);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const err = (name, message) => new DOMException(message, name);

  class Characteristic extends EventTarget {
    constructor(device, id, handlers) {
      super();
      Object.assign(this, { device, uuid: uuid(id), handlers, value: null, notifying: false, epoch: device.epoch });
    }
    alive() {
      if (!this.device.gatt.connected || this.epoch !== this.device.epoch) throw err('NetworkError', 'GATT Server is disconnected. Cannot perform GATT operations.');
    }
    async exclusive(fn) {
      this.alive();
      if (this.device.busy) throw err('NetworkError', 'GATT operation already in progress.');
      this.device.busy = true;
      try {
        await wait(12);
        this.alive();
        return await fn();
      } finally {
        this.device.busy = false;
      }
    }
    startNotifications() {
      return this.exclusive(() => {
        this.notifying = true;
        return this;
      });
    }
    readValue() {
      return this.exclusive(() => {
        if (!this.handlers.read) throw err('NotSupportedError', 'GATT operation not permitted.');
        return (this.value = new DataView(new Uint8Array(this.handlers.read()).buffer));
      });
    }
    writeValueWithResponse(data) {
      const bytes = [...new Uint8Array(data.buffer ?? data)];
      return this.exclusive(() => this.handlers.write(bytes));
    }
    push(bytes) {
      if (!this.notifying || !this.device.gatt.connected || this.epoch !== this.device.epoch) return;
      this.value = new DataView(new Uint8Array(bytes).buffer);
      this.dispatchEvent(new Event('characteristicvaluechanged'));
    }
  }

  class Device extends EventTarget {
    constructor(name, id) {
      super();
      Object.assign(this, { name, id, epoch: 0, busy: false, outOfRange: false, chars: new Map() });
      this.gatt = {
        connected: false,
        connect: async () => {
          await wait(80);
          if (this.outOfRange) throw err('NetworkError', 'Connection attempt failed.');
          this.epoch++;
          this.busy = false;
          this.chars = this.services();
          this.gatt.connected = true;
          this.timer = setInterval(() => this.second(), 1000);
          return this.gatt;
        },
        disconnect: () => this.lose(),
        getPrimaryService: async (s) => {
          if (!this.gatt.connected) throw err('NetworkError', 'GATT Server is disconnected.');
          if (!this.allowed.has(uuid(s))) throw err('SecurityError', "Origin is not allowed to access the service. Tip: Add the service UUID to 'optionalServices' in requestDevice() options.");
          await wait(8);
          const chars = this.chars.get(uuid(s));
          if (!chars) throw err('NotFoundError', `No Services matching UUID ${uuid(s)} found in Device.`);
          return {
            getCharacteristic: async (c) => {
              await wait(4);
              const hit = chars.find((x) => x.uuid === uuid(c));
              if (!hit) throw err('NotFoundError', `No Characteristics matching UUID ${uuid(c)} found in Service.`);
              return hit;
            },
          };
        },
      };
    }
    lose() {
      if (!this.gatt.connected) return;
      this.gatt.connected = false;
      clearInterval(this.timer);
      this.dispatchEvent(new Event('gattserverdisconnected'));
    }
  }

  /** What the picker would show for these options. */
  const fits = (device, options) =>
    options.filters.some((f) => (f.services ?? []).every((s) => device.advertised.includes(s)) && (!f.namePrefix || device.name.startsWith(f.namePrefix)));

  const lo = (n) => n & 255;
  const hi = (n) => (n >> 8) & 255;

  class Kickr extends Device {
    advertised = [0x1818, 0x1826];
    legs = { on: false, rpm: 90 };
    power = 0;
    rpm = 0;
    load = { kind: 'grade', grade: 0 };
    controlled = false;
    refuseControl = false;
    mute = false;
    log = [];
    revs = 0;
    crankTime = 0;
    withCadence = true;
    loseWrites = 0; // how many commands vanish without an answer
    bridge = 0; // heart rate of a strap paired with the trainer itself

    services() {
      this.controlled = false;
      this.data = new Characteristic(this, 0x2ad2, {});
      this.point = new Characteristic(this, 0x2ad9, { write: (b) => this.command(b) });
      this.cps = new Characteristic(this, 0x2a63, {});
      this.relay = new Characteristic(this, 0x2a37, {});
      const range = new Characteristic(this, 0x2ad8, { read: () => [0, 0, lo(1800), hi(1800), 1, 0] });
      return new Map([
        [uuid(0x1826), [this.data, this.point, range]],
        [uuid(0x1818), [this.cps]],
        ...(this.bridge ? [[uuid(0x180d), [this.relay]]] : []),
      ]);
    }
    command(bytes) {
      const [op] = bytes;
      this.log.push({ at: performance.now(), bytes });
      if (!this.point.notifying || this.loseWrites-- > 0) return;
      let result = 1;
      if (op === 0x00) {
        if (this.refuseControl) result = 4;
        else this.controlled = true;
      } else if (!this.controlled) result = 5;
      else if (op === 0x05) this.load = { kind: 'power', watts: bytes[1] | (bytes[2] << 8) };
      else if (op === 0x11) this.load = { kind: 'grade', grade: (((bytes[3] | (bytes[4] << 8)) << 16) >> 16) / 100 };
      else if (op !== 0x07) result = 2;
      const point = this.point;
      setTimeout(() => point.push([0x80, op, result]), 25);
    }
    second() {
      const want = !this.legs.on ? 0 : this.load.kind === 'power' ? this.load.watts : 150 + this.load.grade * 18;
      this.power += (want - this.power) * 0.7;
      if (Math.abs(want - this.power) < 2) this.power = want;
      this.rpm = this.legs.on ? this.legs.rpm : 0;
      if (this.mute) return;
      if (this.bridge) this.relay.push([0, this.bridge]);
      const speed = this.rpm * 36;
      const c = this.rpm * 2;
      const w = Math.round(this.power);
      if (this.withCadence) this.data.push([0x44, 0, lo(speed), hi(speed), lo(c), hi(c), lo(w), hi(w)]);
      else this.data.push([0x40, 0, lo(speed), hi(speed), lo(w), hi(w)]);
      if (this.rpm) {
        this.revs = (this.revs + 1) & 0xffff;
        this.crankTime = (this.crankTime + Math.round((60 / this.rpm) * 1024)) & 0xffff;
      }
      this.cps.push([0x20, 0, lo(w), hi(w), lo(this.revs), hi(this.revs), lo(this.crankTime), hi(this.crankTime)]);
    }
    get targets() {
      return this.log.filter((l) => l.bytes[0] === 5).map((l) => l.bytes[1] | (l.bytes[2] << 8));
    }
  }

  class Strap extends Device {
    advertised = [0x180d];
    bpm = 60;
    swing = 0; // ms added to every other beat
    n = 0;
    services() {
      this.hr = new Characteristic(this, 0x2a37, {});
      return new Map([
        [uuid(0x180d), [this.hr]],
        [uuid(0x180f), [new Characteristic(this, 0x2a19, { read: () => [77] })]],
      ]);
    }
    second() {
      const rr = Math.round(((60000 / this.bpm + (this.n++ % 2 ? this.swing : -this.swing)) / 1000) * 1024);
      this.hr.push([0x16, Math.round(this.bpm), lo(rr), hi(rr)]);
    }
  }

  /** Has a heart rate service but doesn't advertise it, only sends with “Broadcast HR” on, and never beat intervals. */
  class Watch extends Device {
    advertised = [0x180f, 0x180a, 0xfee7];
    bpm = 72;
    broadcasting = false;
    services() {
      this.hr = new Characteristic(this, 0x2a37, {});
      return new Map([
        [uuid(0x180d), [this.hr]],
        [uuid(0x180f), [new Characteristic(this, 0x2a19, { read: () => [54] })]],
      ]);
    }
    second() {
      if (this.broadcasting) this.hr.push([0x00, this.bpm]);
    }
  }

  const kickr = new Kickr('KICKR CORE 2 A1B2', 'k1');
  const strap = new Strap('TICKR 9F', 's1');
  const watch = new Watch('COROS PACE 3 1A2B3C', 'w1');

  window.fake = {
    kickr,
    strap,
    watch,
    heart: 'strap', // what the rider picks for the heart rate
    requests: [],
    cancelNext: false,
    turnedOff: false, // Bluetooth on the phone or laptop itself
    pedal(rpm = 90) {
      kickr.legs = { on: true, rpm };
    },
    stop() {
      kickr.legs = { on: false, rpm: 0 };
    },
  };

  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      async requestDevice(options) {
        window.fake.requests.push(JSON.parse(JSON.stringify(options)));
        if (!navigator.userActivation.isActive) throw err('SecurityError', "Failed to execute 'requestDevice' on 'Bluetooth': Must be handling a user gesture to show a permission request.");
        if (window.fake.turnedOff) throw err('NotFoundError', 'Bluetooth adapter not available.');
        await wait(60);
        if (window.fake.cancelNext) {
          window.fake.cancelNext = false;
          throw err('NotFoundError', 'User cancelled the requestDevice() chooser.');
        }
        const pick = !options.filters.some((f) => f.services?.includes(0x180d)) ? kickr : window.fake.heart === 'watch' ? watch : strap;
        if (!fits(pick, options)) throw err('NotFoundError', `${pick.name} is not in the list, so the user cancelled the requestDevice() chooser.`);
        pick.allowed = new Set([...options.filters.flatMap((f) => f.services ?? []), ...(options.optionalServices ?? [])].map(uuid));
        return pick;
      },
    },
  });
})();
