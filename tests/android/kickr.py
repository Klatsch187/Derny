"""
A KICKR, a heart rate strap and a COROS watch as Bluetooth devices that an Android emulator can find and connect to.

Bumble (https://google.github.io/bumble) speaks real Bluetooth over the emulator's virtual radio, so
the app is tested together with Android's own Bluetooth. The behaviour is the same as in
tests/e2e/fake-bluetooth.js. The test steers it over HTTP on port 9100:

    GET  /state        what the trainer was told, and what it is doing
    POST /legs?rpm=90  pedal; 0 stops
    POST /heart?bpm=130
    POST /drop         cut the connection to the trainer
    POST /sleep?on=1   stop advertising, like a KICKR that nobody touches
    POST /watch?awake=1&broadcast=1&bpm=130   the watch sleeps at first, so that it isn't in the way
"""

import asyncio
import struct
import sys
import time

from aiohttp import web
from bumble.core import UUID, AdvertisingData
from bumble.device import Device, DeviceConfiguration
from bumble.gatt import Characteristic, CharacteristicValue, Service
from bumble.hci import Address
from bumble.transport import open_transport

NOTIFY = Characteristic.Properties.NOTIFY
INDICATE = Characteristic.Properties.INDICATE
READ = Characteristic.Properties.READ
WRITE = Characteristic.Properties.WRITE


def advertise(name: str, *services: int) -> tuple[bytes, bytes]:
    """Services in the advertisement, the name in the scan response, as the real ones do."""
    data = AdvertisingData([
        (AdvertisingData.FLAGS, bytes([0x06])),
        (AdvertisingData.COMPLETE_LIST_OF_16_BIT_SERVICE_CLASS_UUIDS, b''.join(struct.pack('<H', s) for s in services)),
    ])
    return bytes(data), bytes(AdvertisingData([(AdvertisingData.COMPLETE_LOCAL_NAME, name.encode())]))


class Peripheral:
    name: str
    address: str
    advertised: tuple[int, ...]
    asleep = False

    def __init__(self):
        self.device: Device | None = None
        self.connections = []

    def services(self) -> list[Service]:
        raise NotImplementedError

    def connected(self):
        pass

    async def start(self, source, sink):
        self.device = Device.from_config_with_hci(DeviceConfiguration(name=self.name, address=Address(self.address)), source, sink)
        self.device.add_services(self.services())
        self.device.on('connection', self._on_connection)
        await self.device.power_on()
        await self.advertise()

    async def advertise(self):
        if self.asleep or self.connections or self.device.is_advertising:
            return
        data, response = advertise(self.name, *self.advertised)
        await self.device.start_advertising(advertising_data=data, scan_response_data=response, advertising_interval_min=100, advertising_interval_max=150)

    def _on_connection(self, connection):
        print(f'{self.name}: connected', flush=True)
        self.connections.append(connection)
        self.connected()

        def gone(*_):
            print(f'{self.name}: disconnected', flush=True)
            self.connections.remove(connection)
            asyncio.get_running_loop().create_task(self.advertise())

        connection.on('disconnection', gone)

    async def drop(self):
        for c in list(self.connections):
            await c.disconnect()

    async def set_asleep(self, asleep: bool):
        self.asleep = asleep
        if asleep and self.device.is_advertising:
            await self.device.stop_advertising()
        await self.advertise()


class Kickr(Peripheral):
    name = 'KICKR CORE 2 A1B2'
    address = 'F0:0D:CA:FE:00:01'
    advertised = (0x1818, 0x1826)

    def __init__(self):
        super().__init__()
        self.legs = 0
        self.power = 0.0
        self.load = {'kind': 'grade', 'grade': 0.0}
        self.controlled = False
        self.log = []

    def connected(self):
        self.controlled = False

    def services(self):
        self.data = Characteristic(UUID.from_16_bits(0x2AD2), NOTIFY, 0, b'')
        self.point = Characteristic(UUID.from_16_bits(0x2AD9), WRITE | INDICATE, Characteristic.WRITEABLE, CharacteristicValue(write=self.command))
        self.crank = Characteristic(UUID.from_16_bits(0x2A63), NOTIFY, 0, b'')
        limits = Characteristic(UUID.from_16_bits(0x2AD8), READ, Characteristic.READABLE, struct.pack('<hhH', 0, 1800, 1))
        feature = Characteristic(UUID.from_16_bits(0x2ACC), READ, Characteristic.READABLE, struct.pack('<II', 0x5002, 0x200C))
        return [
            Service(UUID.from_16_bits(0x1826), [feature, self.data, limits, self.point]),
            Service(UUID.from_16_bits(0x1818), [self.crank]),
        ]

    def command(self, connection, value: bytes):
        op = value[0]
        self.log.append({'at': time.monotonic(), 'bytes': list(value)})
        result = 1
        if op == 0x00:
            self.controlled = True
        elif not self.controlled:
            result = 5
        elif op == 0x05:
            self.load = {'kind': 'power', 'watts': struct.unpack_from('<h', value, 1)[0]}
        elif op == 0x11:
            self.load = {'kind': 'grade', 'grade': struct.unpack_from('<h', value, 3)[0] / 100}
        elif op != 0x07:
            result = 2

        async def reply():
            await asyncio.sleep(0.025)
            await self.device.indicate_subscribers(self.point, bytes([0x80, op, result]))

        asyncio.get_running_loop().create_task(reply())

    async def second(self):
        want = 0 if not self.legs else self.load['watts'] if self.load['kind'] == 'power' else 150 + self.load['grade'] * 18
        self.power += (want - self.power) * 0.7
        if abs(want - self.power) < 2:
            self.power = want
        if self.connections:
            await self.device.notify_subscribers(self.data, struct.pack('<HHHh', 0x44, self.legs * 36, self.legs * 2, round(self.power)))

    def state(self):
        return {'connected': len(self.connections), 'load': self.load, 'legs': self.legs, 'power': round(self.power), 'log': self.log}


class Strap(Peripheral):
    name = 'TICKR 9F'
    address = 'F0:0D:CA:FE:00:02'
    advertised = (0x180D,)

    def __init__(self):
        super().__init__()
        self.bpm = 61

    def services(self):
        self.beat = Characteristic(UUID.from_16_bits(0x2A37), NOTIFY, 0, b'')
        level = Characteristic(UUID.from_16_bits(0x2A19), READ, Characteristic.READABLE, bytes([77]))
        return [Service(UUID.from_16_bits(0x180D), [self.beat]), Service(UUID.from_16_bits(0x180F), [level])]

    async def second(self):
        if self.connections:
            await self.device.notify_subscribers(self.beat, struct.pack('<BBH', 0x16, self.bpm, round(60 / self.bpm * 1024)))


class Watch(Peripheral):
    """Has a heart rate service but doesn't advertise it, only sends while broadcasting, and takes one connection."""

    name = 'COROS PACE 3 1A2B3C'
    address = 'F0:0D:CA:FE:00:03'
    advertised = (0x180F, 0x180A, 0xFEE7)
    asleep = True

    def __init__(self):
        super().__init__()
        self.bpm = 72
        self.broadcasting = False
        self.wanted = False  # whether anybody has asked for the heart rate

    def services(self):
        self.beat = Characteristic(UUID.from_16_bits(0x2A37), NOTIFY, 0, b'')
        self.beat.on('subscription', self._on_subscription)
        level = Characteristic(UUID.from_16_bits(0x2A19), READ | NOTIFY, Characteristic.READABLE, bytes([54]))
        return [Service(UUID.from_16_bits(0x180F), [level]), Service(UUID.from_16_bits(0x180D), [self.beat])]

    def _on_subscription(self, _connection, notify: bool, _indicate: bool):
        print(f'{self.name}: heart rate {"wanted" if notify else "not wanted any more"}', flush=True)
        self.wanted = notify

    def connected(self):
        self.wanted = False

    async def second(self):
        if self.connections and self.broadcasting:
            await self.device.notify_subscribers(self.beat, bytes([0x00, self.bpm]))

    def state(self):
        return {'connected': len(self.connections), 'wanted': self.wanted}


async def heartbeat(*peripherals):
    while True:
        await asyncio.sleep(1)
        for p in peripherals:
            try:
                await p.second()
            except Exception as e:  # a connection that is just going away
                print(f'{p.name}: {type(e).__name__} {e}', flush=True)


def controls(kickr: Kickr, strap: Strap, watch: Watch) -> web.Application:
    async def state(_):
        return web.json_response(kickr.state() | {'strap': len(strap.connections), 'watch': watch.state()})

    async def legs(r):
        kickr.legs = int(r.query['rpm'])
        return web.Response(text='ok')

    async def heart(r):
        strap.bpm = int(r.query['bpm'])
        return web.Response(text='ok')

    async def drop(_):
        await kickr.drop()
        return web.Response(text='ok')

    async def sleep(r):
        await kickr.set_asleep(r.query['on'] == '1')
        return web.Response(text='ok')

    async def wear(r):
        watch.bpm = int(r.query.get('bpm', watch.bpm))
        watch.broadcasting = r.query.get('broadcast', '1' if watch.broadcasting else '0') == '1'
        if 'awake' in r.query:
            await watch.set_asleep(r.query['awake'] != '1')
        return web.Response(text='ok')

    app = web.Application()
    app.add_routes([web.get('/state', state), web.post('/legs', legs), web.post('/heart', heart), web.post('/drop', drop), web.post('/sleep', sleep), web.post('/watch', wear)])
    return app


async def main(radio: str):
    kickr, strap, watch = Kickr(), Strap(), Watch()
    async with await open_transport(f'{radio}name=kickr') as a, await open_transport(f'{radio}name=strap') as b, await open_transport(f'{radio}name=watch') as c:
        await kickr.start(a.source, a.sink)
        await strap.start(b.source, b.sink)
        await watch.start(c.source, c.sink)
        runner = web.AppRunner(controls(kickr, strap, watch))
        await runner.setup()
        await web.TCPSite(runner, '127.0.0.1', 9100).start()
        print('ready', flush=True)
        beat = asyncio.create_task(heartbeat(kickr, strap, watch))
        await a.source.terminated
        beat.cancel()


if __name__ == '__main__':
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else 'android-netsim:'))  # finds the emulator's radio by itself
