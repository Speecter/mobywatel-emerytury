# -*- coding: utf-8 -*-
"""Fikcyjne persony demonstracyjne oraz uniwersalny kalkulator I, II i III filaru (stan prawny: 2026).

Obsługiwane tryby I filaru (`system_filar1`):
- "zus"            — ZUS (powszechny, górniczy, pomostowy, nauczycielski)
- "mundurowy"      — zaopatrzenie emerytalne (ZER MSWiA, WBE MON, BESW)
- "krus"           — Kasa Rolniczego Ubezpieczenia Społecznego (rolnicy i domownicy)
- "stan_spoczynku" — sądy i prokuratura (75% podstawy uposażenia)
"""

ROK_BIEZACY = 2026
EMERYTURA_MINIMALNA_2026_BRUTTO = 1978.49
EMERYTURA_MINIMALNA_2026_NETTO = 1800.43
EMERYTURA_PODSTAWOWA_KRUS_2026 = round(EMERYTURA_MINIMALNA_2026_BRUTTO * 0.90, 2)  # 1780,64 zł
STAWKA_SKLADKI_EMERYTALNEJ = 0.1952
REALNA_WALORYZACJA = 0.015
REALNY_ZWROT_FILARY = 0.025
WIEK_EMERYTALNY = {"K": 60, "M": 65}


def dzielnik_gus_dla_wieku(wiek):
    """Przybliżone średnie dalsze trwanie życia w miesiącach (tablice GUS 2026: 60 -> 264.2, 65 -> 218.9)."""
    return round(max(120.0, 264.2 + (60.0 - float(wiek)) * 9.06), 1)


def brutto_na_netto(brutto):
    zdrowotna = brutto * 0.09
    pit = max(0.0, brutto - 2500.0) * 0.12
    return round(max(0.0, brutto - zdrowotna - pit), 2)


def oblicz_emeryture(persona, plec_calc=None, ofe=None, filar3=None):
    """Uniwersalny kalkulator pierwszej emerytury dla wszystkich organów I filaru + II i III filaru."""
    if persona.get("typ") != "pracujacy":
        return None

    plec = plec_calc if plec_calc in ("K", "M") else persona.get("plec", "K")
    system = persona.get("system_filar1") or ("mundurowy" if persona.get("poza_zus") else "zus")
    wiek_teraz = int(persona.get("wiek", 30))
    staz_teraz = float(persona.get("staz_ogolny_lat", 0))
    pensja = float(persona.get("wynagrodzenie_brutto", 6500.0))

    if persona.get("wiek_emerytalny_override") is not None and plec_calc is None:
        wiek_docelowy = int(persona["wiek_emerytalny_override"])
    elif system == "mundurowy" and plec_calc is None:
        wiek_docelowy = wiek_teraz + max(0, int(round(25.0 - staz_teraz)))
    else:
        wiek_docelowy = WIEK_EMERYTALNY[plec]

    lata_do = max(0, wiek_docelowy - wiek_teraz)
    dzielnik = dzielnik_gus_dla_wieku(wiek_docelowy)

    if system == "mundurowy":
        # ZER MSWiA / WBE (MON) / BESW: 60% po 25 latach służby + 3% za każdy dodatkowy rok (max 75%)
        staz_koncowy = staz_teraz + lata_do
        procent = min(0.75, max(0.40, 0.60 + (staz_koncowy - 25.0) * 0.03))
        brutto_f1 = round(pensja * procent, 2)
    elif system == "krus":
        # KRUS: część składkowa (1% emerytury podstawowej * lata) + uzupełniająca (95% - 0,5% za rok > 20, min 85%)
        lata_skladkowe = staz_teraz + lata_do
        czesc_skladkowa = EMERYTURA_PODSTAWOWA_KRUS_2026 * 0.01 * lata_skladkowe
        wsp_uzup = max(0.85, 0.95 - max(0.0, lata_skladkowe - 20.0) * 0.005)
        czesc_uzupelniajaca = EMERYTURA_PODSTAWOWA_KRUS_2026 * wsp_uzup
        brutto_f1 = round(czesc_skladkowa + czesc_uzupelniajaca, 2)
        if lata_skladkowe >= 25 and brutto_f1 < EMERYTURA_MINIMALNA_2026_BRUTTO:
            brutto_f1 = EMERYTURA_MINIMALNA_2026_BRUTTO
    elif system == "stan_spoczynku":
        # Sądy i prokuratura: standardowo 75% ostatniego wynagrodzenia zasadniczego i dodatku za wysługę
        brutto_f1 = round(pensja * 0.75, 2)
    else:
        # ZUS: emerytura górnicza (wzór zdefiniowanego świadczenia FUS z przelicznikiem) lub system zdefiniowanej składki
        if persona.get("tryb_zus") == "gorniczy":
            kwota_bazowa_2026 = 7140.0
            lata_koncowe = staz_teraz + lata_do
            przelicznik = float(persona.get("przelicznik", 1.5))
            brutto_f1 = round(0.24 * kwota_bazowa_2026 + 0.013 * pensja * lata_koncowe * przelicznik, 2)
        else:
            z = persona.get("zus") or {}
            k0 = float(z.get("konto_glowne", 0.0)) + float(z.get("subkonto", 0.0))
            przelicznik = float(persona.get("przelicznik", 1.0))
            skladka_roczna = pensja * STAWKA_SKLADKI_EMERYTALNEJ * 12.0 * przelicznik
            r = REALNA_WALORYZACJA
            if lata_do > 0:
                fv_k0 = k0 * ((1.0 + r) ** lata_do)
                fv_skladki = skladka_roczna * (((1.0 + r) ** lata_do - 1.0) / r)
            else:
                fv_k0 = k0
                fv_skladki = 0.0
            brutto_f1 = round((fv_k0 + fv_skladki) / dzielnik, 2)

    ofe_obj = persona.get("ofe") if ofe is None else ofe
    f3_list = persona.get("filar3", []) if filar3 is None else filar3
    wzrost_dod = (1.0 + REALNY_ZWROT_FILARY) ** lata_do

    dodatkowe_brutto = 0.0
    dodatkowe_netto = 0.0
    if ofe_obj and float(ofe_obj.get("saldo", 0.0)) > 0:
        m_ofe = (float(ofe_obj["saldo"]) * wzrost_dod) / dzielnik
        dodatkowe_brutto += m_ofe
        dodatkowe_netto += m_ofe * 0.91
    for item in f3_list:
        s = float(item.get("saldo", 0.0))
        if s <= 0:
            continue
        m_prod = (s * wzrost_dod) / dzielnik
        dodatkowe_brutto += m_prod
        dodatkowe_netto += m_prod * (0.90 if item.get("typ") == "IKZE" else 1.0)

    dodatkowe_brutto = round(dodatkowe_brutto, 2)
    dodatkowe_netto = round(dodatkowe_netto, 2)
    netto_f1 = brutto_na_netto(brutto_f1)

    return {
        "system_filar1": system,
        "plec": plec,
        "wiek_docelowy": wiek_docelowy,
        "lata_do": lata_do,
        "rok_przejscia": ROK_BIEZACY + lata_do,
        "brutto_f1": brutto_f1,
        "netto_f1": netto_f1,
        "dodatkowe_brutto": dodatkowe_brutto,
        "dodatkowe_mies": dodatkowe_netto,
        "brutto": round(brutto_f1 + dodatkowe_brutto, 2),
        "netto": round(netto_f1 + dodatkowe_netto, 2),
    }


PERSONY = {
    "marta": {
        "id": "marta",
        "imie": "Marta",
        "nazwisko": "Kowalska",
        "miasto": "Warszawa",
        "rola_krotka": "ZUS (bez OFE)",
        "rola_opis": "Pracująca — ZUS (bez OFE)",
        "typ": "pracujacy",
        "system_filar1": "zus",
        "organ": "ZUS",
        "organ_pelny": "Zakład Ubezpieczeń Społecznych (ZUS)",
        "plec": "K",
        "wiek": 35,
        "pesel": "91071427765",
        "wynagrodzenie_brutto": 8400.0,
        "przelicznik": 1.0,
        "staz_ogolny_lat": 11,
        "staz_etykieta": "11 lat",
        "staz_wymagany_min_lat": 20,
        "uprzywilejowana": False,
        "poza_zus": False,
        "symuluj_blad_autoryzacji": False,
        "zus": {
            "konto_glowne": 131850.40,
            "subkonto": 36549.60,
            "ostatnia_skladka": "15.10.2026"
        },
        "ofe": None,
        "filar3": [
            {
                "id": "ppk-pko",
                "typ": "PPK",
                "filar": "III",
                "firma": "PKO TFI",
                "kod": "PKO",
                "kolor": "#003574",
                "saldo": 16420.50,
                "zysk_pct": "+16,2%"
            },
            {
                "id": "ike-bossa",
                "typ": "IKE",
                "filar": "III",
                "firma": "Bossa.pl (DM BOŚ)",
                "kod": "BOŚ",
                "kolor": "#0F766E",
                "saldo": 34800.00,
                "zysk_pct": "+21,4%"
            }
        ]
    },
    "jan": {
        "id": "jan",
        "imie": "Jan",
        "nazwisko": "Nowak",
        "miasto": "Kraków",
        "rola_krotka": "Strażak PSP",
        "rola_opis": "Strażak PSP (ZER MSWiA)",
        "typ": "pracujacy",
        "system_filar1": "mundurowy",
        "organ": "ZER MSWiA",
        "organ_pelny": "Zakład Emerytalno-Rentowy MSWiA",
        "plec": "M",
        "wiek": 44,
        "wiek_emerytalny_override": 48,
        "pesel": "82041209314",
        "wynagrodzenie_brutto": 8200.0,
        "przelicznik": 1.0,
        "staz_ogolny_lat": 21,
        "staz_etykieta": "21 / 25 lat służby",
        "staz_wymagany_min_lat": 25,
        "uprzywilejowana": True,
        "uprzywilejowana_uwaga": "Po 25 latach służby (2030 r.)",
        "uprzywilejowana_opis": "Funkcjonariusze Państwowej Straży Pożarnej korzystają z systemu zaopatrzenia emerytalnego obsługiwanego przez ZER MSWiA (poza ZUS). Prawo do emerytury mundurowej przysługuje po 25 latach służby — bez konieczności osiągnięcia powszechnego wieku 65 lat. Podstawowy wymiar wynosi 60% uposażenia i rośnie o 3% za każdy kolejny rok (do 75%).",
        "poza_zus": True,
        "symuluj_blad_autoryzacji": False,
        "zus": {
            "konto_glowne": 0.0,
            "subkonto": 0.0
        },
        "ofe": {
            "firma": "PTE PZU „Złota Jesień”",
            "kod": "PZU",
            "kolor": "#003B73",
            "saldo": 14280.40
        },
        "filar3": [
            {
                "id": "ikze-generali",
                "typ": "IKZE",
                "filar": "III",
                "firma": "Generali Investments TFI",
                "kod": "GEN",
                "kolor": "#C5281C",
                "saldo": 22650.00,
                "zysk_pct": "+18,1%"
            }
        ]
    },
    "tomasz": {
        "id": "tomasz",
        "imie": "Tomasz",
        "nazwisko": "Górski",
        "miasto": "Katowice",
        "rola_krotka": "Górnik (ZUS)",
        "rola_opis": "Górnik dołowy — ZUS",
        "typ": "pracujacy",
        "system_filar1": "zus",
        "tryb_zus": "gorniczy",
        "organ": "ZUS",
        "organ_pelny": "Zakład Ubezpieczeń Społecznych (ZUS)",
        "plec": "M",
        "wiek": 48,
        "wiek_emerytalny_override": 51,
        "pesel": "78091804217",
        "wynagrodzenie_brutto": 10800.0,
        "przelicznik": 1.5,
        "staz_ogolny_lat": 22,
        "staz_etykieta": "22 / 25 lat pod ziemią",
        "staz_wymagany_min_lat": 25,
        "uprzywilejowana": True,
        "uprzywilejowana_uwaga": "Po 25 latach pod ziemią (2029 r.)",
        "uprzywilejowana_opis": "Osoby wykonujące pracę górniczą pod ziemią stale i w pełnym wymiarze czasu mogą przejść na emeryturę górniczą w ZUS bez względu na wiek po przepracowaniu 25 lat. Każdy rok pracy górniczej pod ziemią jest objęty ustawowym przelicznikiem (1,5–1,8), co podnosi wyliczone świadczenie.",
        "poza_zus": False,
        "symuluj_blad_autoryzacji": False,
        "zus": {
            "konto_glowne": 412600.00,
            "subkonto": 74850.00,
            "ostatnia_skladka": "15.10.2026"
        },
        "ofe": {
            "firma": "Nationale-Nederlanden PTE",
            "kod": "NN",
            "kolor": "#EA650D",
            "saldo": 41900.00
        },
        "filar3": [
            {
                "id": "ppk-pzu",
                "typ": "PPK",
                "filar": "III",
                "firma": "TFI PZU",
                "kod": "PZU",
                "kolor": "#003B73",
                "saldo": 28450.00,
                "zysk_pct": "+14,9%"
            }
        ]
    },
    "ewa": {
        "id": "ewa",
        "imie": "Ewa",
        "nazwisko": "Wiśniewska",
        "miasto": "Lublin",
        "rola_krotka": "Emerytka",
        "rola_opis": "Emerytka (ZUS)",
        "typ": "emeryt",
        "system_filar1": "zus",
        "organ": "ZUS",
        "organ_pelny": "Zakład Ubezpieczeń Społecznych (ZUS)",
        "plec": "K",
        "wiek": 64,
        "pesel": "62030814528",
        "staz_ogolny_lat": 37,
        "staz_etykieta": "37 lat",
        "staz_wymagany_min_lat": 20,
        "uprzywilejowana": False,
        "poza_zus": False,
        "symuluj_blad_autoryzacji": False,
        "emerytura_biezaca": {
            "kwota_netto": 3128.20,
            "kwota_brutto": 3580.00,
            "nastepna_wyplata": "25.11.2026",
            "dzien_wyplaty": 25,
            "numer_swiadczenia": "E/0482917/22",
            "oddzial_zus": "I Oddział ZUS w Lublinie",
            "waloryzacja_ostatnia": "+5,3% (marzec 2026)"
        },
        "ofe": None,
        "filar3": [
            {
                "id": "ike-pko",
                "typ": "IKE",
                "filar": "III",
                "firma": "PKO TFI",
                "kod": "PKO",
                "kolor": "#003574",
                "saldo": 38400.00,
                "zysk_pct": "+19,5%"
            }
        ]
    },
    "kacper": {
        "id": "kacper",
        "imie": "Kacper",
        "nazwisko": "Zieliński",
        "miasto": "Gdańsk",
        "rola_krotka": "Nieletni",
        "rola_opis": "Nieletni (brak składek)",
        "typ": "brak_danych",
        "system_filar1": "zus",
        "organ": "ZUS",
        "organ_pelny": "Zakład Ubezpieczeń Społecznych (ZUS)",
        "plec": "M",
        "wiek": 17,
        "pesel": "09251404819",
        "staz_ogolny_lat": 0,
        "staz_etykieta": "0 lat",
        "staz_wymagany_min_lat": 25,
        "uprzywilejowana": False,
        "poza_zus": False,
        "symuluj_blad_autoryzacji": False,
        "powod_bledu": "Na Twoim koncie w ZUS nie odnotowano jeszcze składek emerytalnych.",
        "ofe": None,
        "filar3": []
    },
    "michal": {
        "id": "michal",
        "imie": "Michał",
        "nazwisko": "Kamiński",
        "miasto": "Wrocław",
        "rola_krotka": "Tylko ZUS",
        "rola_opis": "Pierwsza praca (6 mies., tylko ZUS)",
        "typ": "pracujacy",
        "system_filar1": "zus",
        "organ": "ZUS",
        "organ_pelny": "Zakład Ubezpieczeń Społecznych (ZUS)",
        "plec": "M",
        "wiek": 23,
        "pesel": "03241905132",
        "wynagrodzenie_brutto": 5400.0,
        "przelicznik": 1.0,
        "staz_ogolny_lat": 0.5,
        "staz_etykieta": "6 miesięcy",
        "staz_wymagany_min_lat": 25,
        "uprzywilejowana": False,
        "poza_zus": False,
        "symuluj_blad_autoryzacji": True,
        "pokaz_promo": True,
        "zus": {
            "konto_glowne": 4905.36,
            "subkonto": 1419.12,
            "ostatnia_skladka": "15.10.2026"
        },
        "ofe": None,
        "filar3": []
    }
}

KATALOG_PRODUKTOW = {
    "II": [
        {
            "typ": "OFE",
            "nazwa": "Otwarty Fundusz Emerytalny",
            "opis": "Część składki inwestowana w II filarze przez PTE.",
            "firmy": [
                {"nazwa": "Nationale-Nederlanden PTE", "kod": "NN", "kolor": "#EA650D"},
                {"nazwa": "PTE PZU „Złota Jesień”", "kod": "PZU", "kolor": "#003B73"},
                {"nazwa": "Generali PTE", "kod": "GEN", "kolor": "#C5281C"},
                {"nazwa": "UNIQA PTE", "kod": "UNQ", "kolor": "#005CA9"},
                {"nazwa": "Allianz Polska PTE", "kod": "ALZ", "kolor": "#003781"},
                {"nazwa": "PKO BP Bankowy PTE", "kod": "PKO", "kolor": "#003574"}
            ]
        }
    ],
    "III": [
        {
            "typ": "IKE",
            "nazwa": "Indywidualne Konto Emerytalne",
            "opis": "Oszczędzanie bez 19% podatku Belki po 60. roku życia.",
            "firmy": [
                {"nazwa": "PKO TFI / inPZU", "kod": "PKO", "kolor": "#003574"},
                {"nazwa": "Bossa.pl (DM BOŚ)", "kod": "BOŚ", "kolor": "#0F766E"},
                {"nazwa": "mBank (eMakler / mBiuro)", "kod": "mB", "kolor": "#D91920"},
                {"nazwa": "Nationale-Nederlanden", "kod": "NN", "kolor": "#EA650D"},
                {"nazwa": "Generali Investments TFI", "kod": "GEN", "kolor": "#C5281C"},
                {"nazwa": "UNIQA TFI", "kod": "UNQ", "kolor": "#005CA9"}
            ]
        },
        {
            "typ": "IKZE",
            "nazwa": "Indywidualne Konto Zabezpieczenia",
            "opis": "Ulga w rocznym PIT od wpłat i 10% podatku przy wypłacie.",
            "firmy": [
                {"nazwa": "Bossa.pl (DM BOŚ)", "kod": "BOŚ", "kolor": "#0F766E"},
                {"nazwa": "PKO TFI", "kod": "PKO", "kolor": "#003574"},
                {"nazwa": "TFI PZU (inPZU)", "kod": "PZU", "kolor": "#003B73"},
                {"nazwa": "mBank (mBiuro Maklerskie)", "kod": "mB", "kolor": "#D91920"},
                {"nazwa": "Generali Investments TFI", "kod": "GEN", "kolor": "#C5281C"},
                {"nazwa": "Nationale-Nederlanden", "kod": "NN", "kolor": "#EA650D"}
            ]
        },
        {
            "typ": "OIPE",
            "nazwa": "Ogólnoeuropejski Produkt Emerytalny",
            "opis": "Europejska emerytura przenośna w UE bez podatku Belki.",
            "firmy": [
                {"nazwa": "Finax (Europejska Emerytura)", "kod": "FNX", "kolor": "#2563EB"}
            ]
        },
        {
            "typ": "PPK",
            "nazwa": "Pracownicze Plany Kapitałowe",
            "opis": "Wspólne wpłaty pracownika, pracodawcy i państwa.",
            "firmy": [
                {"nazwa": "PKO TFI", "kod": "PKO", "kolor": "#003574"},
                {"nazwa": "TFI PZU", "kod": "PZU", "kolor": "#003B73"},
                {"nazwa": "Nationale-Nederlanden", "kod": "NN", "kolor": "#EA650D"},
                {"nazwa": "Generali Investments TFI", "kod": "GEN", "kolor": "#C5281C"},
                {"nazwa": "PFR TFI", "kod": "PFR", "kolor": "#1E293B"},
                {"nazwa": "ING TFI", "kod": "ING", "kolor": "#FF6200"},
                {"nazwa": "BNP Paribas TFI", "kod": "BNP", "kolor": "#00915A"}
            ]
        },
        {
            "typ": "PPE",
            "nazwa": "Pracowniczy Program Emerytalny",
            "opis": "Program grupowy finansowany przez pracodawcę.",
            "firmy": [
                {"nazwa": "ING TFI", "kod": "ING", "kolor": "#FF6200"},
                {"nazwa": "Generali Investments TFI", "kod": "GEN", "kolor": "#C5281C"},
                {"nazwa": "Allianz TFI", "kod": "ALZ", "kolor": "#003781"},
                {"nazwa": "PKO TFI", "kod": "PKO", "kolor": "#003574"},
                {"nazwa": "TFI PZU", "kod": "PZU", "kolor": "#003B73"}
            ]
        }
    ]
}
