# Bombom Mac

Bombom 337 (337.com Türkiye) için sade bir Mac launcher'ı. Hem Intel hem Apple Silicon (M serisi) Mac'lerde çalışır.

![Bombom Mac launcher](docs/launcher.png)

## Özellikler

- Kullanıcı adı ve şifreyle giriş, ardından 337.com'dan canlı sunucu listesi
- Kayıtlı hesaplar: tek tıkla giriş, son girilen sunucu seçili gelir
- Oyun penceresinde **Yenile** düğmesi (Cmd+R)
- Aynı anda birden çok hesap: **+ Yeni launcher aç** (Cmd+N)
- Flash uygulamanın içindedir, ayrıca kurulmaz

## Kurulum

1. [Releases](../../releases/latest) sayfasından `Bombom.dmg` dosyasını indir ve aç.
2. **Bombom** simgesini **Applications** klasörüne sürükle.
3. Uygulamalar klasöründen Bombom'u aç.

İlk açılışta bir kereliğine:

- Mac "Apple doğrulayamadı" derse **Bitti**'ye bas, sonra **Sistem Ayarları > Gizlilik ve Güvenlik > Yine de Aç** de. Uygulama Apple'ın ücretli geliştirici programıyla onaylanmadığı için bu uyarı çıkar.
- M serisi Mac **Rosetta** yüklemek isterse kabul et. İlk açılış 15-20 saniye sürebilir.

## Bilmende fayda var

- Kayıtlı şifreler Mac'te şifrelenmiş durur, ama anahtarı da aynı bilgisayardadır. Ortak kullanılan bir Mac'te hesap kaydetme.
- Açık oyunlar aynı Flash'ı paylaşır. Flash durursa her pencerede **Yenile**'ye bas.
- Bu, 337.com'un resmi uygulaması değildir.

## Geliştirme

| Yol | İçerik |
|---|---|
| `app/` | Uygulamanın kodu (Electron 10.4.7) |
| `build/dmg_yap.py` | Windows'ta ham `dist/Bombom.dmg` üretir. Python ve Pillow ister. Bu haliyle dağıtma: Mac'te çift tıklayınca pencere açmaz. |
| `build/dmg-mac.sh` | Mac'te ham DMG'den dağıtılacak standart `out/Bombom.dmg` dosyasını üretir. |
| `test/` | Sahte sunucuyla uçtan uca test. GitHub Actions'taki **Mac testi** bunu iki Mac türünde çalıştırır. |

`dmg_yap.py` şu iki dosyayı `indirilenler/` klasöründe arar ve özetlerini doğrular:

- `electron.zip`: Electron'un `electron-v10.4.7-darwin-x64.zip` paketi
- `337-mac-5.2.1.zip`: 337'nin resmi Mac istemcisi 5.2.1 (yalnızca Flash eklentisi alınır)
