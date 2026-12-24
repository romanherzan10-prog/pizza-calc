# Šipkomat

Telefon na stojánku sleduje terč na soft šipky, pozná každý hod, počítá hru a hlásí ho česky nahlas.
Webová aplikace bez serveru a bez účtu: obraz z kamery neopouští telefon, hráči a statistiky zůstávají v něm.

## Jak se to používá

1. Terč dobře osvětlit ze dvou stran, aby šipky neházely jeden ostrý stín.
2. Telefon postavit napevno vedle terče, 0,7–1,2 m daleko a 25–50° ze strany. V záběru musí být celý terč i s čísly.
3. Vybrat hru a hráče, zapnout kameru a zkontrolovat, že obrys sedí a dvacítka je nahoře.
4. Házet. Po třetí šipce je vyndat, tím přijde na řadu další hráč.

Když si kamera není jistá, políčko se označí a oprava je na jedno klepnutí. Všechno jde zadat i ručně.

## Hry

X01 (301 až 1001 po stovkách, volné, double nebo master otevření i zavření), Cricket, Count Up, Hodiny,
Shanghai, Killer, Půlení a Bermudy, Vyhazovačka, Baseball, Bob’s 27, Zavírání a Volný trénink.
X01, Cricket a Hodiny jdou hrát na legy a sety. Hraje se ve víc lidech i proti počítači s nastavitelnou úrovní.

## Spuštění

```
npm start      # http://localhost:5180
npm test
```

Nic se nesestavuje. Kamera v prohlížeči funguje jen přes HTTPS nebo na localhostu.
Po změně souborů zvednout číslo `V` v `sw.js`, jinak zůstane v telefonech stará verze.

## Jak je to postavené

| Soubor | Co dělá |
| --- | --- |
| `js/calibrate.js` | najde terč v obraze a spočítá převod z obrazu na terč |
| `js/detect.js` | porovná snímek před hodem a po hodu, najde osu šipky a konec hrotu |
| `js/tipnet.js`, `js/tipnet.json` | malá neuronová síť, která na pruhu podél šipky určí konec hrotu |
| `js/tracker.js` | z porovnání dělá události: šipka, ruka, vyndáno, telefon se pohnul |
| `js/camera.js`, `js/worker.js` | kamera, čekání na klidný obraz, výpočty mimo hlavní vlákno |
| `js/engine.js`, `js/games.js`, `js/checkout.js`, `js/bot.js` | pravidla her, zavírání, soupeř |
| `js/voice.js`, `audio/` | hlasatel: nahrané české klipy, jména čte hlas telefonu |
| `js/app.js`, `js/ui.js`, `js/store.js` | obrazovky a ukládání v telefonu |
| `tools/render_sim.py` | simulátor terče v Blenderu pro učení a měření |

Písmo Saira je pod licencí OFL (`fonts/OFL.txt`).
