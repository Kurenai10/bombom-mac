"""Windows'ta Bombom.dmg üretir (Mac gerekmez).

indirilenler/ içindeki resmi Electron 10.4.7 Mac paketine app/ klasörünü ve 337'nin
Mac istemcisindeki Flash eklentisini ekler; sonucu ISO9660 + Rock Ridge disk
görüntüsü olarak yazar (macOS bunu .dmg olarak doğrudan bağlar).
"""
import base64, hashlib, io, plistlib, stat, struct, time, zipfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DL = ROOT / 'indirilenler'
ELECTRON_SHA256 = '8f01e020563b7fce68dc2e3d4bbf419320d13b088e89eb64f9645e9d73ad88fb'
CLIENT_SHA512 = 'QAL0uztN4Y+cczWrDOPvXLgF/iCQNqX4wMVJwio1CyhoExs2YGEPi5NT++aSZlFC9lYrjGNHRcjbrMQccq5hGg=='
FLASH = 'Bombom.app/Contents/Resources/assets/plugins/PepperFlashPlayer.plugin/'
RES = 'Bombom.app/Contents/Resources/'
SECTOR = 2048
NOW = time.gmtime()


class Node:
    def __init__(self, mode, data=b'', link=None):
        self.mode, self.data, self.link = mode, data, link
        self.kids, self.parent = {}, self
        self.lba = self.size = 0
    is_dir = property(lambda s: stat.S_ISDIR(s.mode))


root = Node(0o040755)


def add(path, node):
    *dirs, name = path.strip('/').split('/')
    d = root
    for part in dirs:
        if part not in d.kids:
            d.kids[part] = Node(0o040755)
            d.kids[part].parent = d
        d = d.kids[part]
    if node.is_dir and name in d.kids:
        return
    node.parent = d
    d.kids[name] = node


def add_zip(z, prefix, target, skip=()):
    for i in z.infolist():
        if not i.filename.startswith(prefix) or i.filename in skip:
            continue
        mode = i.external_attr >> 16
        path = target + i.filename[len(prefix):]
        if i.filename.endswith('/'):
            add(path, Node(0o040755))
        elif stat.S_ISLNK(mode):
            add(path, Node(0o120755, link=z.read(i).decode()))
        else:
            add(path, Node(0o100755 if mode & 0o100 else 0o100644, z.read(i)))


def file(path, data):
    add(path, Node(0o100644, data))


# --- uygulama içeriği ---------------------------------------------------------
electron = (DL / 'electron.zip').read_bytes()
client = (DL / '337-mac-5.2.1.zip').read_bytes()
assert hashlib.sha256(electron).hexdigest() == ELECTRON_SHA256, 'electron.zip bozuk'
assert base64.b64encode(hashlib.sha512(client).digest()).decode() == CLIENT_SHA512, '337 paketi bozuk'

z = zipfile.ZipFile(io.BytesIO(electron))
PLIST = 'Electron.app/Contents/Info.plist'
add_zip(z, 'Electron.app/', 'Bombom.app/', skip={PLIST, 'Electron.app/Contents/Resources/default_app.asar'})
plist = plistlib.loads(z.read(PLIST))
plist.pop('ElectronAsarIntegrity', None)
plist.update(CFBundleName='Bombom', CFBundleDisplayName='Bombom', CFBundleIdentifier='com.kurenai.bombom-mac',
             CFBundleShortVersionString='1.1.0', CFBundleVersion='1.1.0', CFBundleIconFile='bombom.icns')
file('Bombom.app/Contents/Info.plist', plistlib.dumps(plist))
add_zip(zipfile.ZipFile(io.BytesIO(client)), FLASH, RES + 'PepperFlashPlayer.plugin/')
icns = io.BytesIO()
Image.open(ROOT / 'build/icon.png').save(icns, 'ICNS')
file(RES + 'bombom.icns', icns.getvalue())
for p in sorted((ROOT / 'app').rglob('*')):
    if p.is_file():
        file(RES + 'app/' + p.relative_to(ROOT / 'app').as_posix(), p.read_bytes())
add('Applications', Node(0o120755, link='/Applications'))
file('ILK ACILIS.txt', (ROOT / 'build/ilk-acilis.txt').read_bytes())

# --- ISO9660 + Rock Ridge -----------------------------------------------------
both16 = lambda n: struct.pack('<H', n) + struct.pack('>H', n)
both32 = lambda n: struct.pack('<I', n) + struct.pack('>I', n)
sectors = lambda n: (n + SECTOR - 1) // SECTOR
STAMP = bytes([NOW.tm_year - 1900, NOW.tm_mon, NOW.tm_mday, NOW.tm_hour, NOW.tm_min, NOW.tm_sec, 0])


def rock_ridge(node, name):
    out = b''
    if name is None and node is root:  # yalnızca kökün "." kaydı
        out += b'SP\x07\x01\xbe\xef\x00'
    links = 2 + sum(k.is_dir for k in node.kids.values()) if node.is_dir else 1
    out += b'PX\x24\x01' + both32(node.mode) + both32(links) + both32(0) + both32(0)
    if name is not None and name != '..':
        n = name.encode()
        out += b'NM' + bytes([5 + len(n), 1, 0]) + n
    if node.link is not None:
        comps = b'\x08\x00' if node.link.startswith('/') else b''
        for c in node.link.strip('/').split('/'):
            comps += b'\x04\x00' if c == '..' else bytes([0, len(c.encode())]) + c.encode()
        out += b'SL' + bytes([5 + len(comps), 1, 0]) + comps
    if name is None and node is root:
        out += b'ER' + bytes([18, 1, 10, 0, 0, 1]) + b'RRIP_1991A'
    return out


def record(node, iso, name, susp=True):
    rr = rock_ridge(node, name) if susp else b''
    pad = b'' if len(iso) % 2 else b'\0'
    size = 33 + len(iso) + len(pad) + len(rr)
    size += size % 2
    assert size <= 254, name
    r = bytes([size, 0]) + both32(node.lba) + both32(node.size) + STAMP
    r += bytes([2 if node.is_dir else 0, 0, 0]) + both16(1) + bytes([len(iso)]) + iso + pad + rr
    return r.ljust(size, b'\0')


def dir_bytes(d):
    # ISO adları sıra numarasıdır; gerçek adları Rock Ridge taşır.
    recs = [record(d, b'\0', None), record(d.parent, b'\1', '..')]
    for n, name in enumerate(sorted(d.kids), 1):
        k = d.kids[name]
        k.iso = b'%08d' % n if k.is_dir else b'%08d.;1' % n
        recs.append(record(k, k.iso, name))
    out = b''
    for r in recs:  # kayıt sektör sınırını aşamaz
        if len(out) % SECTOR + len(r) > SECTOR:
            out = out.ljust(sectors(len(out)) * SECTOR, b'\0')
        out += r
    return out.ljust(sectors(len(out)) * SECTOR, b'\0')


dirs = [root]  # genişlik öncelikli: yol tablosunun istediği sıra
for d in dirs:
    dir_bytes(d)
    dirs += [d.kids[n] for n in sorted(d.kids) if d.kids[n].is_dir]
files = [k for d in dirs for k in d.kids.values() if not k.is_dir and k.link is None]


def path_table(end):
    out, number = b'', {id(d): i for i, d in enumerate(dirs, 1)}
    for d in dirs:
        iso = b'\0' if d is root else d.iso
        out += bytes([len(iso), 0]) + struct.pack(end + 'IH', d.lba, number[id(d.parent)]) + iso + b'\0' * (len(iso) % 2)
    return out


pt_size = len(path_table('<'))
lba = 18 + 2 * sectors(pt_size)
for d in dirs:
    d.lba, d.size = lba, len(dir_bytes(d))
    lba += sectors(d.size)
for f in files:
    f.lba, f.size = (lba, len(f.data)) if f.data else (0, 0)
    lba += sectors(f.size)

text = lambda s, n: s.encode().ljust(n)
date = time.strftime('%Y%m%d%H%M%S00', NOW).encode() + b'\0'
none = b'0' * 16 + b'\0'
pt = sectors(pt_size)
pvd = b'\x01CD001\x01\0' + text('', 32) + text('BOMBOM', 32) + bytes(8) + both32(lba) + bytes(32)
pvd += both16(1) + both16(1) + both16(SECTOR) + both32(pt_size)
pvd += struct.pack('<II', 18, 0) + struct.pack('>II', 18 + pt, 0) + record(root, b'\0', None, susp=False)
pvd += text('', 128 * 4) + text('', 37 * 3) + date + date + none + none + b'\x01\0'

(ROOT / 'dist').mkdir(exist_ok=True)
out = ROOT / 'dist' / 'Bombom.dmg'
with open(out, 'wb') as fh:
    def put(at, data):
        fh.seek(at * SECTOR)
        fh.write(data)
    put(16, pvd.ljust(SECTOR, b'\0'))
    put(17, b'\xffCD001\x01'.ljust(SECTOR, b'\0'))
    put(18, path_table('<'))
    put(18 + pt, path_table('>'))
    for d in dirs:
        put(d.lba, dir_bytes(d))
    for f in files:
        if f.data:
            put(f.lba, f.data)
    fh.truncate(lba * SECTOR)
print(out, out.stat().st_size, 'bayt,', len(files), 'dosya')
