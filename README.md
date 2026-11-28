# mEmerytura

Klikalny prototyp nowej usługi **mEmerytura** w aplikacji mObywatel (kategoria *Opłaty i podatki*), opracowany w ramach **mObywatel Challenge**.

**[Otwórz klikalne demo online (GitHub Pages)](https://speecter.github.io/mobywatel-emerytury/)**

Celem projektu jest udostępnienie obywatelom prostego, spójnego widoku przyszłej lub bieżącej emerytury oraz zintegrowanego podglądu wszystkich trzech filarów systemu emerytalnego w Polsce w jednym miejscu na telefonie.

> [!NOTE]
> Prototyp korzysta wyłącznie z fikcyjnych profili i danych demonstracyjnych. Nie stanowi oficjalnej usługi administracji publicznej ani aplikacji mObywatel i nie łączy się z rejestrami państwowymi.

---

## Zakres prototypu

- **Zgoda i silne uwierzytelnianie (SCA)** — ekran zgody na pobranie danych z właściwego organu I filaru z widoczną notą RODO oraz potwierdzenie przez Face ID / biometrię lub PIN mObywatela.
- **Automatyczna kalkulacja pierwszej emerytury** — wyliczanie prognozowanego świadczenia (netto i brutto) na podstawie wieku i płci z mObywatela (`60 lat` kobiety / `65 lat` mężczyźni lub indywidualny próg w zawodach uprzywilejowanych), z uwzględnieniem środków z II i III filaru w czasie rzeczywistym.
- **Dodawanie i zarządzanie produktami II i III filaru** — podpinanie kont **OFE** (II filar) oraz **IKE, IKZE, OIPE, PPK, PPE** (III filar) z wyborem instytucji, ponowną weryfikacją tożsamości, walidacją ustawowego limitu 1 konta (dla OFE, IKE, IKZE i OIPE; przy zachowaniu możliwości wielu rachunków PPK/PPE) oraz usuwaniem kont w opcji **Zarządzaj**. Dodanie lub usunięcie produktu natychmiast przelicza szacowaną emeryturę.
- **Widok dla emeryta i przypomnienia** — podgląd bieżącej emerytury, daty najbliższej wypłaty oraz przełącznik alertu powiadomień.
- **Obsługa wyjątków i edukacja** — dedykowany ekran braku danych dla osób niepełnoletnich bez składek, pełnoekranowe powiadomienie informujące o II i III filarze oraz osadzony **Asystent mEmerytura**.

---

## Podgląd interfejsu

### 1. Wejście do usługi z ekranu Usługi
Nowa pozycja **mEmerytura** dostępna bezpośrednio w zakładce *Usługi* (kategoria *Opłaty i podatki*).

![Ekran Usługi z ikoną mEmerytury](showcase_img/Zrzut%20ekranu%202026-11-28%20221512.png)

### 2. Ekran początkowy przy pierwszym wejściu i zgoda RODO
Przy pierwszym uruchomieniu usługi użytkownik widzi zakres przekazywanych danych, informację o źródle danych I filaru oraz notę prawną RODO przed wyrażeniem zgody.

![Ekran początkowy zgody przy pierwszym wejściu do mEmerytury](showcase_img/Zrzut%20ekranu%202026-11-28%20222149.png)

### 3. Widok dla osoby pracującej
Automatyczna symulacja pierwszej emerytury (netto i brutto) z podsumowaniem zgromadzonych środków, planowanego roku przejścia na emeryturę oraz podpiętych produktów II (OFE) i III filaru (PPK, IKE).

![Ekran mEmerytury dla osoby pracującej](showcase_img/Zrzut%20ekranu%202026-11-28%20221733.png)

### 4. Widok dla emeryta
Podgląd aktualnie pobieranej emerytury (netto i brutto), daty kolejnej wypłaty z ZUS, przycisku włączenia alertu o przelewie oraz dodatkowych oszczędności z III filaru.

![Ekran mEmerytury dla emerytki](showcase_img/Zrzut%20ekranu%202026-11-28%20221657.png)

### 5. Silne uwierzytelnianie — potwierdzanie tożsamości
Każde udostępnienie danych i dodanie produktu wymaga potwierdzenia tożsamości przez Face ID / biometrię lub PIN mObywatela.

![Ekran potwierdzania tożsamości Face ID lub PIN](showcase_img/Zrzut%20ekranu%202026-11-28%20221914.png)

### 6. Przejście do serwisu instytucji i dodanie produktu II/III filaru
Po weryfikacji tożsamości użytkownik przechodzi do serwisu wybranej instytucji prowadzącej dany filar (np. PPK, IKE, IKZE, OIPE, OFE), aby potwierdzić udostępnienie stanu rachunku i dodać produkt do mEmerytury.

![Ekran udostępnienia danych i przejścia do serwisu firmy prowadzącej filar](showcase_img/Zrzut%20ekranu%202026-11-28%20221939.png)

### 7. Powiadomienie o usłudze mEmerytura i dodatkowych filarach
Pełnoekranowy komunikat edukacyjny informujący obywatela o usłudze **mEmerytura** oraz możliwościach budowania dodatkowych oszczędności w II i III filarze.

![Powiadomienie o funkcji mEmerytura i filarach emerytalnych](showcase_img/Zrzut%20ekranu%202026-11-28%20221745.png)

---

## Silnik kalkulacji I filaru

Kalkulator ([serwer/persony.py](serwer/persony.py) oraz [mockup/app.js](mockup/app.js)) jest niezależny od warstwy interfejsu — zmiana parametrów osoby automatycznie dostosowuje ekran zgody, etykiety oraz wzór obliczeń.

| Tryb (`system_filar1`) | Obsługiwane organy i grupy | Metoda wyliczenia (2026) |
| :--- | :--- | :--- |
| `zus` | **ZUS** — system powszechny, górnicy, emerytury pomostowe, nauczyciele | Kapitał początkowy + przyszłe składki (`19,52%` × przelicznik) waloryzowane realnie, dzielone przez średnie dalsze trwanie życia GUS. |
| `mundurowy` | **ZER MSWiA**, **WBE (MON)**, **BESW** — służby mundurowe | Zaopatrzenie emerytalne: `60%` podstawy uposażenia po 25 latach służby + `3%` za każdy dodatkowy rok (maks. `75%`). |
| `krus` | **KRUS** — rolnicy, małżonkowie i domownicy | Część składkowa (`1%` emerytury podstawowej za każdy rok) + część uzupełniająca (`85%–95%` emerytury podstawowej), z gwarancją minimum po 25 latach. |
| `stan_spoczynku` | **Sądy i prokuratury** — sędziowie, prokuratorzy | `75%` ostatniego wynagrodzenia zasadniczego i dodatku za wysługę lat. |

### Przeliczanie II i III filaru oraz netto
- Środki zgromadzone w **OFE** oraz **IKE, IKZE, OIPE, PPK, PPE** są kapitalizowane do roku przejścia na emeryturę i doliczane do miesięcznego świadczenia (z uwzględnieniem `10%` zryczałtowanego podatku dla IKZE, `9%` składki dla OFE oraz zwolnienia z podatku Belki dla IKE, OIPE, PPK i PPE).
- Konwersja brutto → netto dla I filaru stosuje reguły 2026 r. (`9%` składki zdrowotnej oraz `12%` PIT ponad kwotę wolną `2 500 zł/mies.`).
- Opcjonalne pole `wiek_emerytalny_override` pozwala modelować wcześniejsze progi (np. `55/60` dla emerytur pomostowych lub wiek osiągnięcia 25 lat służby / pracy pod ziemią).

---

## Profile demonstracyjne

Przełączane w menu górnym (`Usługi ⌄` / `mEmerytura ⌄`):

| Osoba | Wiek | Organ / tryb | Scenariusz |
| :--- | :---: | :--- | :--- |
| **Marta Kowalska** | 35 | ZUS (`zus`) | Pracująca bez OFE, aktywne PPK i IKE |
| **Jan Nowak** | 44 | ZER MSWiA (`mundurowy`) | Strażak PSP (21/25 lat służby), OFE + IKZE |
| **Tomasz Górski** | 48 | ZUS (`zus`, przelicznik `1,5`) | Górnik dołowy (22/25 lat pod ziemią), OFE + PPK |
| **Ewa Wiśniewska** | 64 | ZUS (`emeryt`) | Bieżąca emerytura, data wypłaty, alert powiadomień |
| **Kacper Zieliński** | 17 | ZUS (`brak_danych`) | Osoba niepełnoletnia bez składek — dedykowany ekran błędu |
| **Michał Kamiński** | 23 | ZUS (`zus`) | Pierwsza praca (6 mies., tylko ZUS), powiadomienie o filarach, scenariusz przerwanej autoryzacji u dostawcy |

---

## Uruchomienie

### Demo online (GitHub Pages)

Statyczna wersja prototypu (z pełnym kalkulatorem, wszystkimi profilami i lokalnym Asystentem mEmerytura) jest automatycznie budowana i publikowana przez GitHub Actions ([.github/workflows/pages.yml](.github/workflows/pages.yml)):

- **https://speecter.github.io/mobywatel-emerytury/**

### Lokalnie (Python 3.9+)

Serwer opiera się wyłącznie na bibliotece standardowej Pythona (nie wymaga `pip install`).

```bash
cd mobywatel-emerytury
python3 serwer/server.py
```

Aplikacja uruchamia się pod adresem `http://127.0.0.1:8791`.

### Docker Compose

```bash
cd mobywatel-emerytury
docker compose up --build
```

### Integracja z modelem językowym (np. Bielik)

Domyślnie asystent działa w trybie lokalnym bez klucza API. Aby podłączyć model zgodny z OpenAI Chat Completions (Ollama, vLLM, LM Studio), utwórz plik `.env` na podstawie `.env.example`:

```env
PROVIDER=zgodny
OPENAI_BASE_URL=http://127.0.0.1:11434/v1
MODEL=<nazwa-modelu>
MODEL_API_KEY=
```

W kontenerze Docker dla modelu uruchomionego na hoście użyj adresu `http://host.docker.internal:<port>/v1`.

---

## Struktura katalogów

```text
mobywatel-emerytury/
├── .github/workflows/
│   └── pages.yml         # Automatyczny build i publikacja demo na GitHub Pages
├── serwer/
│   ├── server.py         # Serwer HTTP (ThreadingHTTPServer) i REST API (/api/bootstrap, /api/agent, /api/health)
│   ├── persony.py        # Profile demonstracyjne, katalog II/III filaru i silnik kalkulacji I–III filaru
│   ├── agent.py          # Asystent mEmerytura (tryb lokalny + API zgodne z OpenAI)
│   └── build_pages.py    # Generator statycznej paczki dla GitHub Pages (_site/ + bootstrap.json)
├── mockup/
│   ├── index.html        # Makieta iPhone, widoki Usługi, Zgoda, mEmerytura, SCA, Autoryzacja, Powiadomienie
│   ├── style.css         # Styl i przejścia oparte na wzorcu mobywatel-ai
│   └── app.js            # Logika interfejsu, stany ekranów i kalkulacja w czasie rzeczywistym
├── showcase_img/         # Zrzuty ekranu prototypu osadzone w README.md
├── LICENSE               # Licencja MIT (wraz z notą praw autorskich mobywatel-ai)
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

---

## Licencja

Kod prototypu udostępniany jest na licencji **MIT** — pełny tekst znajduje się w pliku [LICENSE](LICENSE). Projekt wykorzystuje wybrane elementy warstwy stylów i przejść z projektu bazowego `mobywatel-ai` (Copyright © 2026 Janusz Cieszyński, licencja MIT). Wszystkie ikony i ilustracje SVG zostały przygotowane odrębnie na potrzeby prototypu.

Licencja MIT nie obejmuje nazw, oznaczeń i znaków towarowych aplikacji **mObywatel**, instytucji publicznych (m.in. ZUS, KRUS, ZER MSWiA, WBE, BESW) ani instytucji finansowych wymienionych wyłącznie w celach demonstracyjnych.
