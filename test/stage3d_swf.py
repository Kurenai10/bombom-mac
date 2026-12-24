"""test/stage3d.swf üretir: Stage3D ile mavi ekran çizer, sürücü adını sayfadaki rapor() işlevine yollar."""
import struct
from pathlib import Path

def u30(n):
    out = b''
    while True:
        b = n & 127; n >>= 7
        out += bytes([b | (128 if n else 0)])
        if not n: return out

strings, spaces, names = [], [], []
def idx(pool, item):
    if item not in pool: pool.append(item)
    return pool.index(item) + 1
S = lambda s: idx(strings, s)
NS = lambda pkg: idx(spaces, b'\x16' + u30(S(pkg)))
Q = lambda name, pkg='': idx(names, b'\x07' + u30(NS(pkg)) + u30(S(name)))
S(''); NS('')
INDEX = idx(names, b'\x1b' + u30(1))  # [0] erişimi; ad alanı kümesi 1 = genel

T, RET = b'\xd0', b'\x47'
get = lambda n: b'\x66' + u30(Q(n))
lex = lambda n, p: b'\x60' + u30(Q(n, p))
s = lambda t: b'\x2c' + u30(S(t))
call = lambda n, c: b'\x4f' + u30(Q(n)) + u30(c)
byte = lambda n: b'\x24' + bytes([n])
short = lambda n: b'\x25' + u30(n)
stage3d = T + get('stage') + get('stage3Ds') + byte(0) + b'\x66' + u30(INDEX)
report = lambda value: lex('ExternalInterface', 'flash.external') + s('rapor') + value + call('call', 2)
start = T + b'\x30'

init = start + T + b'\x49\x00' + stage3d + b'\xd5'
init += b'\xd1' + s('context3DCreate') + T + get('onCtx') + call('addEventListener', 2)
init += b'\xd1' + s('error') + T + get('onErr') + call('addEventListener', 2)
init += b'\xd1' + call('requestContext3D', 0) + RET
ctx = start + b'\xd1' + get('target') + get('context3D') + b'\xd6'
ctx += b'\xd2' + short(400) + short(300) + byte(0) + b'\x27' + call('configureBackBuffer', 4)
ctx += report(b'\xd2' + get('driverInfo')) + T + s('enterFrame') + T + get('onFrame') + call('addEventListener', 2) + RET
frame = start + stage3d + get('context3D') + b'\xd6\xd2' + byte(0) + byte(0) + byte(1) + call('clear', 3) + b'\xd2' + call('present', 0) + RET
err = start + report(s('HATA ') + b'\xd1' + get('text') + b'\xa0') + RET
sprite = lex('Sprite', 'flash.display')
script = start + T + sprite + b'\x2a\x30' + b'\x58\x00' + b'\x1d' + b'\x68' + u30(Q('Test3D')) + RET
# yöntemler: 0 kurucu, 1 onCtx, 2 onFrame, 3 onErr, 4 sınıf kurucusu, 5 betik
bodies = [init, ctx, frame, err, RET, script]
params = [0, 1, 1, 1, 0, 0]
instance = u30(Q('Test3D')) + u30(Q('Sprite', 'flash.display')) + b'\x00\x00\x00' + u30(3)
for i, n in enumerate(['onCtx', 'onFrame', 'onErr'], 1):
    instance += u30(Q(n)) + b'\x01\x00' + u30(i)
scripts = u30(1) + u30(5) + u30(1) + u30(Q('Test3D')) + b'\x04\x00\x00'

abc = struct.pack('<HH', 16, 46) + b'\0\0\0' + u30(len(strings) + 1)
abc += b''.join(u30(len(x.encode())) + x.encode() for x in strings)
abc += u30(len(spaces) + 1) + b''.join(spaces) + u30(2) + u30(1) + u30(1)
abc += u30(len(names) + 1) + b''.join(names)
abc += u30(6) + b''.join(u30(p) + b'\0' + b'\0' * p + b'\0\0' for p in params) + b'\0'
abc += u30(1) + instance + u30(4) + b'\0' + scripts + u30(6)
for i, code in enumerate(bodies):
    abc += u30(i) + u30(8) + u30(3) + u30(0) + u30(8) + u30(len(code)) + code + b'\0\0'

tag = lambda t, d: struct.pack('<HI', t << 6 | 63, len(d)) + d
body = bytes.fromhex('7800055f00000fa000000c0100') + tag(69, struct.pack('<I', 8)) + tag(9, b'\xff\0\0')
body += tag(82, struct.pack('<I', 1) + b'\0' + abc) + tag(76, struct.pack('<HH', 1, 0) + b'Test3D\0') + tag(1, b'') + tag(0, b'')
Path(__file__).with_name('stage3d.swf').write_bytes(b'FWS\x0f' + struct.pack('<I', len(body) + 8) + body)
