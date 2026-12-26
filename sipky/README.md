# Šipkomat

Telefon na stojánku sleduje terč na soft šipky, pozná každý hod, počítá hru a hlásí ho česky nahlas.
Webová aplikace bez vlastního serveru a bez účtu. Obraz z kamery se zpracuje v telefonu a ven jde, jen když hráč sám pošle záběry nebo zapne jejich posílání.
Hráči a statistiky zůstávají v telefonu.

## Jak se to používá

1. Terč dobře osvětlit ze dvou stran, aby šipky neházely jeden ostrý stín.
2. Telefon postavit napevno vedle terče, 0,7–1,2 m daleko a 25–45° ze strany (úhel ukazuje zaměřování). V záběru musí být celý terč i s čísly.
3. Vybrat hru a hráče, zapnout kameru a zkontrolovat, že obrys sedí a dvacítka je nahoře.
4. Napoprvé proběhne učení: třikrát po třech šipkách, aplikace řekne, co vidí, a hráč čísla potvrdí nebo opraví.
   Jde přeskočit a kdykoli zopakovat z úvodní obrazovky.
5. Házet. Po třetí šipce je vyndat, tím přijde na řadu další hráč.

Když si kamera není jistá, nabídne dvě nejpravděpodobnější čísla a stačí klepnout na to správné. Otázka zůstane
i po vyndání šipek a na odpověď počká i závěrečná šipka. Všechno jde zadat i ručně.

### Šipky mimo terč

- **Zapíchnutá vedle** (okraj s čísly, rám, zeď): přečte se jako každá jiná a ohlásí se „mimo“. Bez otázky jen tehdy, když
  hrot jasně za okrajem vidí obě sítě, jinak aplikace nabídne i nejbližší pole.
- **Odražená nebo spadlá**: na terči po ní nic nezůstane, proto se v každém snímku kamery hledá samotný pád (`js/flight.js`).
  Zapíše se a ohlásí hned. Když pak přijde čtvrtá šipka, byl pád omyl a nahradí ho.
- **Co kamera neviděla vůbec**, doplní se jako mimo při vyndání šipek, aby kolo mělo tři šipky. Pod skóre zůstane do dalšího
  hodu poznámka s tlačítkem Opravit. Šipka, kterou kamera viděla a nepřečetla, se neztratí: aplikace se na ni zeptá.

### Učení a záběry z her

Opravené a potvrzené hody učí aplikaci dál. Počítá z nich délku a sklon šipek každého hráče a pozná, když na daném terči
čte všechno o kousek vedle stejným směrem (`fitShift` v `js/learn.js`); čtení pak o ten kousek posune. V simulaci
s mřížkou posunutou o 6 mm to po třiceti šipkách zvedlo úspěšnost ze 72 na 87 %, u přesné mřížky nemění nic.

Každá hra ukládá do telefonu záběr před a po každé šipce, co aplikace četla a co hráč nechal zapsané. Výsledek zápasu
a Nastavení ukazují, kolik procent šipek přečetla správně. Tlačítko „Poslat záběry z terče“ udělá jeden soubor z hodů,
které ještě neodešly, opravené mají přednost. Úložiště má strop 150 MB, pak se mažou nejdřív odeslané a správně
přečtené. Soubor přehraje a vyhodnotí `node tools/samples.mjs soubor.txt`.

Kdo má kód, může si v Nastavení (nebo odkazem `#zabery=KÓD`) zapnout posílání po každé hře. Neodeslané záběry pak odejdou
samy, když hra skončí, a když není signál, tak po další hře nebo po připojení (`js/send.js`). Bez kódu neodchází nic.

- Příjem je Supabase Edge Function `sipkomat-zabery` ze souboru `server/zabery.ts`, záběry leží v soukromém bucketu `sipkomat`.
  Úložiště bere nejvýš 300 MB.
- Funkce zná jen otisky dvou kódů. Telefon smí jen přidávat, číst a mazat jde jen druhým kódem. Kódy v repozitáři nejsou.
  Když se čtecí kód ztratí, nasadí se funkce znovu s otiskem nového.
- `SIPKOMAT_KOD=… node tools/zabery.mjs složka` záběry stáhne, `node tools/samples.mjs složka` je vyhodnotí najednou.

## Jak přesně čte

Měřeno jen na simulaci: 36 vykreslených scén, na kterých se síť neučila, každá v devíti podmínkách (doostření, otřes, stín hráče,
displej, LED kruh, blikající světlo, pohnutý terč, starší šipky zhoupnuté dopadem), dohromady 972 šipek.

| Telefon ze strany | šipek | první číslo správně | zapsáno špatně bez otázky | nepřečteno |
| --- | --- | --- | --- | --- |
| 25–45° | 486 | 92 % | 0 % | 1 % |
| pod 25° | 243 | 78 % | 5 % | 7 % |
| 45° a víc | 243 | 79 % | 3 % | 3 % |

Zbytek jsou šipky, na které se aplikace zeptá. Naučený sklon šipek hráče v simulaci přesnost měřitelně nezvedl.

Na scénách, kde část šipek trčí vedle terče (24 scén, 648 hodů ve stejných devíti podmínkách), je správně 80 %, bez otázky
špatně 1 % a nepřečteno 11 %. Nepřečtené se doplní nebo se na ně aplikace zeptá. Odraženou šipku pozná pád v 52 z 65 případů.
Na skutečném terči tahle čísla změřená nejsou, hráč hlásil opravu asi jedné šipky ze tří. Skutečnou úspěšnost ukazuje
aplikace po každé hře.

## Hry

X01 (301 až 1001 po stovkách, volné, double nebo master otevření i zavření), Cricket, Count Up, Hodiny,
Shanghai, Killer, Půlení a Bermudy, Vyhazovačka, Baseball, Bob’s 27, Zavírání a Volný trénink.
X01, Cricket a Hodiny jdou hrát na legy a sety. Hraje se ve víc lidech i proti počítači s nastavitelnou úrovní.

## Online zápas

Dva hráči, každý doma u svého terče a se svým telefonem. Na úvodní obrazovce zvolit Online, poslat kamarádovi
odkaz (nebo nadiktovat osmimístný kód) a po jeho připojení zápas začne sám. Hody jednoho se hned ukážou a ohlásí
u druhého. Když spojení vypadne nebo se stránka znovu načte, zápas počká a hody se doplní.

- Hází se střídavě. Druhý je na řadě, až když je zapsané celé skóre prvního: tři šipky (nebo přehoz či zavření)
  a žádná nečeká na potvrzení. Do té doby se jeho šipky nepočítají, i kdyby je kamera viděla.
- Telefony se domlouvají přes veřejné bezplatné MQTT servery (seznam `RELAYS` v `js/relay.js`), na všechny naráz.
  Stačí, když běží jeden, ale provoz těchto serverů nikdo nezaručuje.
- Zprávy jsou šifrované klíčem odvozeným z kódu zápasu. Server vidí jen adresu telefonu, čas a velikost zpráv.
- Platný záznam hry drží telefon, který zápas založil. Druhý své tahy ukáže hned a čeká na potvrzení.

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
| `js/boardnet.js`, `js/boardnet.json` | druhá síť, která se dívá na celý terč a odliší novou šipku od stínu, displeje a zhoupnuté starší šipky |
| `js/learn.js`, `js/shots.js`, `js/send.js` | učení z potvrzených hodů, ukládání záběrů a jejich odeslání |
| `js/tracker.js` | z porovnání dělá události: šipka, ruka, vyndáno, telefon se pohnul |
| `js/flight.js` | pozná pád odražené šipky v pohybu |
| `js/camera.js`, `js/worker.js` | kamera, čekání na klidný obraz, výpočty mimo hlavní vlákno |
| `js/engine.js`, `js/games.js`, `js/checkout.js`, `js/bot.js` | pravidla her, zavírání, soupeř |
| `js/voice.js`, `audio/` | hlasatel: nahrané české klipy, jména čte hlas telefonu |
| `js/relay.js` | spojení dvou telefonů: kód, šifra a malý MQTT klient |
| `js/online.js`, `js/room.js` | pravidla online zápasu, doplnění ztracených zpráv, návrat po výpadku |
| `js/app.js`, `js/ui.js`, `js/store.js` | obrazovky a ukládání v telefonu |
| `tools/render_sim.py` | simulátor terče v Blenderu pro učení a měření |

Písmo Saira je pod licencí OFL (`fonts/OFL.txt`).
